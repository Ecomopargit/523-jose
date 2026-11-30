import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";

import { adminDb } from "@/lib/firebase-admin";
import { hasIdentityDocument } from "@/lib/documents";
import {
  CREDIT_GRACE_DAYS,
  CREDIT_MAX,
  CREDIT_MIN,
  CREDIT_OPEN_STATUSES,
  CREDIT_REQUIRES_IDENTITY,
  CREDIT_REQUIRES_LOCATION,
  type CreditEligibility,
  type CreditMemberSnapshot,
  type CreditRequest,
  type CreditStatus,
} from "@/lib/credit-types";
import { effectiveMemberStatus } from "@/lib/member-status";
import { parseLocation } from "@/lib/location-types";

const DAY_MS = 24 * 60 * 60 * 1000;

export function toIso(value: unknown): string {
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

export function effectiveStatusOf(data: DocumentData) {
  return effectiveMemberStatus({
    status: data.status ? String(data.status) : null,
    lastDepositAt: toIso(data.lastDepositAt) || null,
    activatedAt: toIso(data.activatedAt) || null,
    activeUntil: toIso(data.activeUntil) || null,
    coverageUntilDate: data.coverageUntilDate ? String(data.coverageUntilDate) : null,
  });
}

/** Regras de elegibilidade: ativo, carência de 30 dias e nenhum pedido em aberto. */
export function computeEligibility(
  member: DocumentData,
  openRequestId: string | null,
  documentTypes: string[],
  now = new Date(),
): CreditEligibility {
  const reasons: string[] = [];
  const status = effectiveStatusOf(member);

  const reference = toIso(member.activatedAt) || toIso(member.createdAt);
  const referenceDate = reference ? new Date(reference) : null;
  const days =
    referenceDate && !Number.isNaN(referenceDate.getTime())
      ? Math.floor((now.getTime() - referenceDate.getTime()) / DAY_MS)
      : null;

  if (status === "bloqueado") {
    reasons.push("Seu cadastro está bloqueado.");
  } else if (status === "pendente") {
    reasons.push("Ative o seu cadastro para solicitar crédito.");
  } else if (status === "inadimplente") {
    reasons.push("Sua ativação está vencida. Regularize para solicitar crédito.");
  }

  if (status === "ativo" && (days === null || days < CREDIT_GRACE_DAYS)) {
    const missing = days === null ? CREDIT_GRACE_DAYS : CREDIT_GRACE_DAYS - days;
    reasons.push(
      `Carência de ${CREDIT_GRACE_DAYS} dias: faltam ${missing} ${missing === 1 ? "dia" : "dias"} para liberar o crédito.`,
    );
  }

  const identity = hasIdentityDocument(documentTypes);
  if (CREDIT_REQUIRES_IDENTITY && !identity) {
    reasons.push("Envie sua CNH ou RG para solicitar crédito.");
  }

  const hasLocation = Boolean(parseLocation(member.location));
  if (CREDIT_REQUIRES_LOCATION && !hasLocation) {
    reasons.push("Compartilhe sua localização para solicitar crédito.");
  }

  if (openRequestId) {
    reasons.push("Você já tem um pedido de crédito em andamento.");
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    max: CREDIT_MAX,
    min: CREDIT_MIN,
    graceDays: CREDIT_GRACE_DAYS,
    daysSinceActivation: days,
    openRequestId,
    hasIdentityDocument: identity,
    hasLocation,
  };
}

export function creditFromDoc(doc: DocumentSnapshot<DocumentData>): CreditRequest {
  const data = doc.data() ?? {};
  const status = String(data.status ?? "solicitado") as CreditStatus;
  return {
    id: doc.id,
    memberId: String(data.memberId ?? ""),
    memberName: String(data.memberName ?? "Associado"),
    memberCpf: String(data.memberCpf ?? ""),
    memberEmail: String(data.memberEmail ?? ""),
    value: num(data.value),
    pixKey: String(data.pixKey ?? ""),
    reason: String(data.reason ?? ""),
    status,
    requestedAt: toIso(data.requestedAt),
    decidedAt: toIso(data.decidedAt),
    decidedByName: String(data.decidedByName ?? ""),
    adminNote: String(data.adminNote ?? ""),
    location: parseLocation(data.location),
  };
}

export function isOpenStatus(status: unknown) {
  return CREDIT_OPEN_STATUSES.includes(String(status) as CreditStatus);
}

/** Pedidos de um associado (ordenação em memória: sem índice composto). */
export async function listMemberCredits(memberId: string) {
  const snap = await adminDb.collection("creditRequests").where("memberId", "==", memberId).get();
  return snap.docs.map(creditFromDoc).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

export async function listAllCredits(limit = 300) {
  const snap = await adminDb
    .collection("creditRequests")
    .orderBy("requestedAt", "desc")
    .limit(Math.min(Math.max(limit, 1), 1000))
    .get();
  return snap.docs.map(creditFromDoc);
}

export function memberSnapshot(id: string, data: DocumentData): CreditMemberSnapshot {
  return {
    id,
    nome: String(data.nome ?? ""),
    cpf: String(data.cpf ?? ""),
    email: String(data.email ?? ""),
    telefone: String(data.telefone ?? ""),
    cidade: String(data.cidade ?? ""),
    estado: String(data.estado ?? ""),
    status: effectiveStatusOf(data),
    createdAt: toIso(data.createdAt),
    activatedAt: toIso(data.activatedAt),
    activeUntil: toIso(data.activeUntil),
    saldoDisponivel: num(data.saldoDisponivel),
    saldoBonus: num(data.saldoBonus),
    depositosCount: num(data.depositosCount),
    notasAdmin: String(data.notasAdmin ?? ""),
    location: parseLocation(data.location),
  };
}
