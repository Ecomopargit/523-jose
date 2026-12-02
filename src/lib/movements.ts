import type { DocumentData, QueryDocumentSnapshot, Query } from "firebase-admin/firestore";

import { adminDb } from "@/lib/firebase-admin";
import type {
  Movement,
  MovementKind,
  MovementStatus,
  MovementsResponse,
  MovementsSummary,
} from "@/lib/movements-types";

/** Statuses de saque que ainda não foram pagos nem rejeitados (valor "reservado"). */
export const OPEN_WITHDRAWAL_STATUSES = ["solicitado", "processando"];

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function toIso(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  const maybe = value as { toDate?: () => Date };
  return typeof maybe.toDate === "function" ? maybe.toDate().toISOString() : "";
}

const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const PAYMENT_STATUS: Record<string, { status: MovementStatus; label: string }> = {
  approved: { status: "confirmado", label: "Confirmado" },
  pending: { status: "pendente", label: "Aguardando PIX" },
  rejected: { status: "recusado", label: "Recusado" },
  cancelled: { status: "recusado", label: "Cancelado" },
  expired: { status: "recusado", label: "Expirado" },
};

const WITHDRAWAL_STATUS: Record<string, { status: MovementStatus; label: string }> = {
  solicitado: { status: "pendente", label: "Em análise" },
  processando: { status: "pendente", label: "Em processamento" },
  pago: { status: "confirmado", label: "Pago" },
  rejeitado: { status: "recusado", label: "Rejeitado" },
};

const CREDIT_STATUS: Record<string, { status: MovementStatus; label: string }> = {
  solicitado: { status: "pendente", label: "Em análise" },
  aprovado: { status: "pendente", label: "Aprovado" },
  liberado: { status: "confirmado", label: "Liberado" },
  recusado: { status: "recusado", label: "Recusado" },
};

type Doc = QueryDocumentSnapshot<DocumentData>;

function creditMovement(doc: Doc): Movement {
  const data = doc.data();
  const mapped = CREDIT_STATUS[String(data.status ?? "solicitado")] ?? CREDIT_STATUS.solicitado!;
  const parts: string[] = [];
  if (data.status === "recusado" && data.adminNote) parts.push(`Motivo: ${String(data.adminNote)}`);
  else if (data.reason) parts.push(String(data.reason));
  return {
    id: `credito:${doc.id}`,
    kind: "credito",
    direction: "entrada",
    amount: num(data.value),
    status: mapped.status,
    statusLabel: mapped.label,
    title: "Crédito subsidiado",
    detail: parts.join(" · "),
    date: toIso(data.requestedAt),
    memberId: String(data.memberId ?? ""),
    memberName: String(data.memberName ?? ""),
    memberEmail: "",
  };
}

function pixMovement(kind: MovementKind, title: string, doc: Doc): Movement {
  const data = doc.data();
  const mapped = PAYMENT_STATUS[String(data.status ?? "pending")] ?? PAYMENT_STATUS.pending!;
  const reserve = num(data.reserveAmount);
  const fee = num(data.feeAmount);
  const days = num(data.coverageDays);
  const parts: string[] = [];
  if (days > 1) parts.push(`${days} dias de ativação`);
  if (reserve > 0) parts.push(`reserva ${brl(reserve)}`);
  if (fee > 0) parts.push(`taxa ${brl(fee)}`);
  return {
    id: `${kind}:${doc.id}`,
    kind,
    direction: "entrada",
    amount: num(data.amount),
    status: mapped.status,
    statusLabel: mapped.label,
    title,
    detail: parts.join(" · "),
    date: toIso(data.approvedAt) || toIso(data.createdAt),
    memberId: String(data.memberId ?? ""),
    memberName: "",
    memberEmail: "",
  };
}

function withdrawalMovement(doc: Doc): Movement {
  const data = doc.data();
  const mapped = WITHDRAWAL_STATUS[String(data.status ?? "solicitado")] ?? WITHDRAWAL_STATUS.solicitado!;
  const parts: string[] = [];
  if (data.pixKey) parts.push(`PIX ${String(data.pixKey)}`);
  if (data.status === "rejeitado" && data.adminNote) parts.push(`Motivo: ${String(data.adminNote)}`);
  const status = String(data.status ?? "solicitado");
  // Saque pago: data do pagamento. Pedido em aberto: data da solicitação.
  const date =
    status === "pago"
      ? toIso(data.updatedAt) || toIso(data.decidedAt) || toIso(data.requestedAt)
      : toIso(data.requestedAt);
  return {
    id: `saque:${doc.id}`,
    kind: "saque",
    direction: "saida",
    amount: num(data.value),
    status: mapped.status,
    statusLabel: mapped.label,
    title: "Saque via PIX",
    detail: parts.join(" · "),
    date,
    memberId: String(data.memberId ?? ""),
    memberName: String(data.memberName ?? ""),
    memberEmail: "",
  };
}

function bonusMovement(doc: Doc): Movement {
  const data = doc.data();
  const group = num(data.groupNumber);
  return {
    id: `bonus:${doc.id}`,
    kind: "bonus",
    direction: "entrada",
    amount: num(data.amount),
    status: "confirmado",
    statusLabel: "Creditado",
    title: "Bônus Indique e Ganhe",
    detail: group > 0 ? `${group}º grupo de 3 indicações` : "",
    date: toIso(data.createdAt),
    memberId: String(data.referrerId ?? ""),
    memberName: "",
    memberEmail: "",
  };
}

async function run(query: Query<DocumentData>) {
  const snap = await query.get();
  return snap.docs;
}

export function summarize(items: Movement[]): MovementsSummary {
  const summary: MovementsSummary = { entradas: 0, saques: 0, bonus: 0, emAnalise: 0 };
  for (const item of items) {
    if (item.kind === "saque") {
      if (item.status === "confirmado") summary.saques += item.amount;
      if (item.status === "pendente") summary.emAnalise += item.amount;
    } else if (item.status === "confirmado" && item.kind !== "credito") {
      // Crédito liberado é empréstimo, não entra no total depositado.
      if (item.kind === "bonus") summary.bonus += item.amount;
      else summary.entradas += item.amount;
    }
  }
  return summary;
}

async function attachMembers(items: Movement[]) {
  const ids = [...new Set(items.map((item) => item.memberId).filter(Boolean))];
  const names = new Map<string, { nome: string; email: string }>();
  for (let index = 0; index < ids.length; index += 100) {
    const refs = ids.slice(index, index + 100).map((id) => adminDb.collection("users").doc(id));
    const snaps = await adminDb.getAll(...refs);
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data()!;
      names.set(snap.id, { nome: String(data.nome ?? ""), email: String(data.email ?? "") });
    }
  }
  return items.map((item) => {
    const member = names.get(item.memberId);
    return {
      ...item,
      memberName: member?.nome || item.memberName || "Associado",
      memberEmail: member?.email || item.memberEmail,
    };
  });
}

/**
 * Junta todas as movimentações financeiras (ativações, depósitos, recorrências,
 * saques e bônus). Com `memberId` traz só as do associado; sem ele, as mais recentes de todos.
 */
export async function listMovements(options: {
  memberId?: string;
  limit?: number;
}): Promise<MovementsResponse> {
  const { memberId } = options;
  const limit = Math.min(Math.max(options.limit ?? (memberId ? 500 : 200), 1), 1000);
  const db = adminDb;

  const scoped = (collection: string, field: string, orderField: string) => {
    const base = db.collection(collection);
    return memberId
      ? base.where(field, "==", memberId)
      : base.orderBy(orderField, "desc").limit(limit);
  };

  const [activations, deposits, recurring, withdrawals, bonuses, credits, userSnap] = await Promise.all([
    run(scoped("activationPayments", "memberId", "createdAt")),
    run(scoped("depositPayments", "memberId", "createdAt")),
    run(scoped("recurringCharges", "memberId", "createdAt")),
    run(scoped("withdrawals", "memberId", "requestedAt")),
    run(scoped("bonusCredits", "referrerId", "createdAt")),
    run(scoped("creditRequests", "memberId", "requestedAt")),
    memberId ? db.collection("users").doc(memberId).get() : Promise.resolve(null),
  ]);

  const paymentKinds = new Set(["ativacao", "deposito", "recorrencia"]);
  const all: Movement[] = [
    ...activations.map((doc) => pixMovement("ativacao", "Ativação via PIX", doc)),
    ...deposits.map((doc) => pixMovement("deposito", "Depósito via PIX", doc)),
    ...recurring.map((doc) => pixMovement("recorrencia", "Cobrança recorrente", doc)),
    ...withdrawals.map(withdrawalMovement),
    ...bonuses.map(bonusMovement),
    ...credits.map(creditMovement),
  ]
    // Só o concretizado: esconde PIX cancelado/expirado/recusado (gerou e não pagou).
    .filter((item) => item.date && !(paymentKinds.has(item.kind) && item.status === "recusado"))
    .sort((a, b) => b.date.localeCompare(a.date));

  const items = await attachMembers(all.slice(0, memberId ? 1000 : limit * 2));
  const summary = summarize(items);

  let availableToWithdraw: number | null = null;
  if (memberId && userSnap?.exists) {
    const data = userSnap.data()!;
    const gross = num(data.saldoDisponivel) + num(data.saldoBonus);
    availableToWithdraw = Math.max(0, Math.round((gross - summary.emAnalise) * 100) / 100);
  }

  return { items, summary, availableToWithdraw };
}
