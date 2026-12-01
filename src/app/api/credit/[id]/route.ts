import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser } from "@/lib/api-auth";
import { creditFromDoc } from "@/lib/credit";
import type { CreditAction, CreditStatus } from "@/lib/credit-types";
import { writeAudit } from "@/lib/audit";
import { adminDb } from "@/lib/firebase-admin";
import { creditNotice, notifyMember } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

class CreditError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Transições permitidas: ação → { status atual → próximo status }. */
const TRANSITIONS: Record<CreditAction, Partial<Record<CreditStatus, CreditStatus>>> = {
  aprovar: { solicitado: "aprovado" },
  recusar: { solicitado: "recusado", aprovado: "recusado" },
  liberar: { aprovado: "liberado" },
};

/**
 * Decisão do admin sobre um pedido de crédito.
 * `aprovar`: aceita o pedido · `liberar`: PIX enviado ao associado · `recusar`: exige motivo.
 * Não mexe no saldo do associado.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { authUser, member: adminMember } = await requireAdminUser(request);
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      action?: CreditAction;
      adminNote?: string;
    };

    const action = body.action;
    if (!action || !(action in TRANSITIONS)) {
      throw new CreditError("Ação inválida.", 400);
    }
    const adminNote = body.adminNote?.trim().slice(0, 500) || "";
    if (action === "recusar" && !adminNote) {
      throw new CreditError("Informe o motivo da recusa para o associado.", 400);
    }

    const ref = adminDb.collection("creditRequests").doc(id);
    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new CreditError("Pedido não encontrado.", 404);
      const current = String(snap.data()?.status ?? "solicitado") as CreditStatus;
      const next = TRANSITIONS[action][current];
      if (!next) {
        throw new CreditError("Este pedido não pode mais receber essa ação.", 409);
      }
      tx.update(ref, {
        status: next,
        adminNote: adminNote || String(snap.data()?.adminNote ?? ""),
        decidedAt: FieldValue.serverTimestamp(),
        decidedBy: authUser.uid,
        decidedByName: String(adminMember?.nome || authUser.email || "Administrador"),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    const updated = await ref.get();
    const item = creditFromDoc(updated);

    // Histórico de quem decidiu + aviso ao associado. Falha aqui não desfaz a decisão.
    try {
      await writeAudit({
        type: "credito",
        refId: id,
        memberId: item.memberId,
        memberName: item.memberName,
        value: item.value,
        action,
        adminId: authUser.uid,
        adminName: String(adminMember?.nome || authUser.email || "Administrador"),
        note: item.adminNote,
      });
      const result = await notifyMember(item.memberId, creditNotice(action, { id, value: item.value, adminNote: item.adminNote }));
      if (result.errors.length) console.warn("notify credit", id, result.errors);
    } catch (error) {
      console.error("credit audit/notify", id, error);
    }

    return NextResponse.json({ ok: true, item });
  } catch (error) {
    if (error instanceof CreditError || error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível atualizar o pedido." },
      { status: 500 },
    );
  }
}
