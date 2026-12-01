import { FieldValue } from "firebase-admin/firestore";

import { writeAudit, type AuditAction } from "@/lib/audit";
import { adminDb } from "@/lib/firebase-admin";
import { notifyMember, withdrawalNotice } from "@/lib/notify";

/**
 * O admin muda o status do saque direto no Firestore (painel/app). Depois da mudança,
 * esta rotina registra no histórico quem decidiu e avisa o associado — uma única vez por status.
 */

/** Só varre saques alterados depois disso (evita avisar sobre saques antigos já resolvidos). */
const SWEEP_SINCE = new Date("2026-12-01T21:00:00Z");

export type WithdrawalActor = { id: string; name: string };

const STATUS_ACTION: Record<string, AuditAction | undefined> = {
  processando: "processando",
  pago: "pago",
  rejeitado: "rejeitado",
};

/** Retorna true se processou algo novo (primeira vez nesse status). */
export async function processWithdrawalEvent(id: string, actor?: WithdrawalActor): Promise<boolean> {
  const ref = adminDb.collection("withdrawals").doc(id);

  const claimed = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const data = snap.data()!;
    const status = String(data.status ?? "");
    const action = STATUS_ACTION[status];
    if (!action || data.auditedStatus === status) return null;
    tx.update(ref, { auditedStatus: status });
    return { data, status, action };
  });
  if (!claimed) return false;

  const { data, status, action } = claimed;
  const adminId = actor?.id || String(data.decidedBy ?? "");
  const adminName = actor?.name || String(data.decidedByName ?? "") || "Administrador";
  const value = Number(data.value ?? 0);

  await writeAudit({
    type: "saque",
    refId: id,
    memberId: String(data.memberId ?? ""),
    memberName: String(data.memberName ?? ""),
    value,
    action,
    adminId,
    adminName,
    note: String(data.adminNote ?? ""),
  });
  if (actor) {
    await ref.update({ decidedBy: actor.id, decidedByName: actor.name, decidedAt: FieldValue.serverTimestamp() });
  }

  if ((status === "pago" || status === "rejeitado") && data.notifiedStatus !== status) {
    const result = await notifyMember(
      String(data.memberId ?? ""),
      withdrawalNotice(status, { id, value, pixKey: String(data.pixKey ?? ""), adminNote: String(data.adminNote ?? "") }),
    );
    await ref.update({ notifiedStatus: status, notifiedAt: FieldValue.serverTimestamp() });
    if (result.errors.length) console.warn("notify withdrawal", id, result.errors);
  }
  return true;
}

/** Rede de segurança (cron): processa saques alterados que ainda não passaram por `processWithdrawalEvent`. */
export async function sweepWithdrawalEvents(budgetMs = 6000) {
  const started = Date.now();
  const snap = await adminDb.collection("withdrawals").where("updatedAt", ">", SWEEP_SINCE).limit(100).get();
  let processed = 0;
  for (const doc of snap.docs) {
    if (Date.now() - started > budgetMs) break;
    const data = doc.data();
    if (data.auditedStatus === data.status) continue;
    if (await processWithdrawalEvent(doc.id)) processed += 1;
  }
  return { checked: snap.size, processed };
}
