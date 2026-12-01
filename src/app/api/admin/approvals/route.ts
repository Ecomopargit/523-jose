import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser } from "@/lib/api-auth";
import { listAudit, type AuditAction, type AuditEntry } from "@/lib/audit";
import { adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const iso = (value: unknown) => {
  const maybe = value as { toDate?: () => Date } | undefined;
  return typeof maybe?.toDate === "function" ? maybe.toDate().toISOString() : "";
};

const CREDIT_ACTION: Record<string, AuditAction | undefined> = {
  aprovado: "aprovar",
  liberado: "liberar",
  recusado: "recusar",
};
const WITHDRAWAL_ACTION: Record<string, AuditAction | undefined> = {
  pago: "pago",
  rejeitado: "rejeitado",
};

/**
 * Histórico de quem aprovou, pagou ou recusou o quê (créditos e saques).
 * Decisões anteriores ao registro de auditoria entram a partir dos próprios pedidos (último responsável conhecido).
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdminUser(request);
    const limit = Number(new URL(request.url).searchParams.get("limit")) || 1000;
    const audit = await listAudit(limit);
    const known = new Set(audit.map((entry) => entry.id));
    const legacy: AuditEntry[] = [];

    const [credits, withdrawals] = await Promise.all([
      adminDb.collection("creditRequests").where("decidedAt", "!=", null).limit(1000).get(),
      adminDb.collection("withdrawals").where("status", "in", ["pago", "rejeitado"]).limit(1000).get(),
    ]);

    for (const doc of credits.docs) {
      const data = doc.data();
      const action = CREDIT_ACTION[String(data.status)];
      const id = `credito_${doc.id}_${action}`;
      if (!action || known.has(id)) continue;
      legacy.push({
        id,
        type: "credito",
        refId: doc.id,
        memberId: String(data.memberId ?? ""),
        memberName: String(data.memberName ?? ""),
        value: Number(data.value ?? 0),
        action,
        adminId: String(data.decidedBy ?? ""),
        adminName: String(data.decidedByName ?? "") || "Não registrado",
        note: String(data.adminNote ?? ""),
        at: iso(data.decidedAt),
      });
    }
    for (const doc of withdrawals.docs) {
      const data = doc.data();
      const action = WITHDRAWAL_ACTION[String(data.status)];
      const id = `saque_${doc.id}_${action}`;
      if (!action || known.has(id)) continue;
      legacy.push({
        id,
        type: "saque",
        refId: doc.id,
        memberId: String(data.memberId ?? ""),
        memberName: String(data.memberName ?? ""),
        value: Number(data.value ?? 0),
        action,
        adminId: String(data.decidedBy ?? ""),
        adminName: String(data.decidedByName ?? "") || "Não registrado (antes do histórico)",
        note: String(data.adminNote ?? ""),
        at: iso(data.decidedAt) || iso(data.updatedAt),
      });
    }

    const items = [...audit, ...legacy].sort((a, b) => b.at.localeCompare(a.at));
    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível carregar o histórico." },
      { status: 500 },
    );
  }
}
