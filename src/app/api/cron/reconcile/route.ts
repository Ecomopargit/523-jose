import { NextRequest, NextResponse } from "next/server";

import { isValidCronRequest, reconcilePayments } from "@/lib/payment-reconcile";
import { sweepWithdrawalEvents } from "@/lib/withdrawal-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Chamada a cada 5 minutos pela função agendada (`netlify/functions/reconcile-payments.mjs`). */
async function handle(request: NextRequest) {
  if (!isValidCronRequest(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  try {
    const summary = await reconcilePayments({ budgetMs: 8000 });
    if (summary.approved > 0 || summary.failed > 0) console.log("cron reconcile", summary);
    // Rede de segurança: avisa/registra saques decididos cujo aviso não chegou a ser enviado.
    const withdrawals = await sweepWithdrawalEvents(5000).catch((error) => {
      console.error("cron withdrawals sweep", error);
      return null;
    });
    return NextResponse.json({ ok: true, ...summary, withdrawals });
  } catch (error) {
    console.error("cron reconcile", error);
    return NextResponse.json({ error: "Falha ao conferir pagamentos." }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
