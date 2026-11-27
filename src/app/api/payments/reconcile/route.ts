import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser, requireAuthUser } from "@/lib/api-auth";
import { reconcilePayments } from "@/lib/payment-reconcile";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Confere os PIX recentes do associado logado e credita o que o webhook não entregou.
 * O app chama ao abrir e ao voltar do app do banco; o admin pode passar `memberId`.
 */
export async function POST(request: NextRequest) {
  try {
    const decoded = await requireAuthUser(request);
    const body = (await request.json().catch(() => ({}))) as { memberId?: string };
    let memberId = decoded.uid;

    if (body.memberId && body.memberId !== decoded.uid) {
      await requireAdminUser(request);
      memberId = String(body.memberId);
    }

    const summary = await reconcilePayments({ memberId, budgetMs: 8000 });
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("payments reconcile", error);
    return NextResponse.json({ error: "Não foi possível conferir os pagamentos." }, { status: 500 });
  }
}
