import { FieldValue } from "firebase-admin/firestore";

import type { AuditAction, AuditEntry, AuditType } from "@/lib/audit-types";
import { adminDb } from "@/lib/firebase-admin";

/** Histórico de decisões do admin (quem aprovou, pagou ou recusou o quê). Só a API grava. */

export type { AuditAction, AuditEntry, AuditType };

/** Grava a decisão. O id é fixo por pedido+ação, então repetir a chamada não duplica. */
export async function writeAudit(entry: Omit<AuditEntry, "id" | "at">) {
  const id = `${entry.type}_${entry.refId}_${entry.action}`;
  try {
    await adminDb
      .collection("auditLogs")
      .doc(id)
      .create({ ...entry, at: FieldValue.serverTimestamp() });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 6) return false; // já existe
    throw error;
  }
}

const toIso = (value: unknown) => {
  const maybe = value as { toDate?: () => Date } | undefined;
  return typeof maybe?.toDate === "function" ? maybe.toDate().toISOString() : "";
};

export async function listAudit(limit = 500): Promise<AuditEntry[]> {
  const snap = await adminDb
    .collection("auditLogs")
    .orderBy("at", "desc")
    .limit(Math.min(Math.max(limit, 1), 2000))
    .get();
  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      type: data.type as AuditType,
      refId: String(data.refId ?? ""),
      memberId: String(data.memberId ?? ""),
      memberName: String(data.memberName ?? ""),
      value: Number(data.value ?? 0),
      action: data.action as AuditAction,
      adminId: String(data.adminId ?? ""),
      adminName: String(data.adminName ?? ""),
      note: String(data.note ?? ""),
      at: toIso(data.at),
    };
  });
}
