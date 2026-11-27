import { NextRequest, NextResponse } from "next/server";

import {
  applyApprovedActivation,
  getActivationPaymentByMpId,
  syncActivationPaymentStatus,
} from "@/lib/activation-payments";
import { getMercadoPagoPayment, mapMpStatus, verifyMercadoPagoWebhook } from "@/lib/mercadopago";
import { applyApprovedDeposit, getDepositByMpId, syncDeposit } from "@/lib/deposit-payments";
import {
  applyRecurringAuthorizedPayment,
  creditRecurringPaymentWebhook,
  syncRecurringPreapproval,
} from "@/lib/recurring-payments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Tópicos cujo `id` é de um pagamento (ou ordem) que sabemos consultar. Os demais são ignorados. */
const PAYMENT_TOPICS = new Set(["", "payment", "order", "orders"]);

export async function POST(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams;
    const body = (await request.json().catch(() => ({}))) as {
      data?: { id?: string | number };
      id?: string | number;
      type?: string;
      topic?: string;
      action?: string;
    };

    // O Mercado Pago avisa em dois formatos: webhook (`data.id` no corpo/query) e IPN (`?id=...&topic=...`).
    const dataId =
      body?.data?.id != null
        ? String(body.data.id)
        : query.get("data.id") || query.get("id") || (body?.id != null ? String(body.id) : null);
    const topic = String(body.type || body.topic || query.get("type") || query.get("topic") || "").toLowerCase();

    // A assinatura NÃO bloqueia o processamento. Este endpoint só usa o `id` recebido: o estado real vem
    // sempre da API do Mercado Pago com o nosso token e a aplicação é idempotente. Rejeitar por assinatura
    // fazia pagamentos reais ficarem sem crédito quando o aviso vinha sem `x-signature` (formato IPN) ou
    // com segredo divergente. Mantemos o registro para diagnóstico.
    const xSignature = request.headers.get("x-signature");
    if (xSignature) {
      const signatureOk = verifyMercadoPagoWebhook({
        xSignature,
        xRequestId: request.headers.get("x-request-id"),
        dataId: query.get("data.id") || dataId,
      });
      if (!signatureOk) console.warn("mercadopago webhook: assinatura divergente (processado mesmo assim)", { dataId, topic });
    }

    if (!dataId) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    if (topic === "subscription_preapproval" || topic === "preapproval") {
      await syncRecurringPreapproval(dataId);
      return NextResponse.json({ ok: true, type: "recurring_status" });
    }
    if (topic === "subscription_authorized_payment" || topic === "authorized_payment") {
      await applyRecurringAuthorizedPayment(dataId);
      return NextResponse.json({ ok: true, type: "recurring_charge" });
    }
    if (!PAYMENT_TOPICS.has(topic)) {
      // merchant_order, chargebacks etc.: o id não é de pagamento; responder 200 evita retentativas inúteis.
      return NextResponse.json({ ok: true, ignored: `topic_${topic}` });
    }

    // Sempre reconsulta o pagamento na API MP (fonte da verdade).
    const mp = await getMercadoPagoPayment(dataId);
    const status = mapMpStatus(mp.status);
    const mpId = String(mp.id || dataId);
    const payment = await getActivationPaymentByMpId(mpId);

    if (payment) {
      if (status === "approved") await applyApprovedActivation(payment);
      else await syncActivationPaymentStatus(payment);
      return NextResponse.json({ ok: true, type: "activation" });
    }

    const deposit = await getDepositByMpId(mpId);
    if (deposit) {
      if (status === "approved") await applyApprovedDeposit(deposit);
      else await syncDeposit(deposit);
      return NextResponse.json({ ok: true, type: "deposit" });
    }

    const recurring = await creditRecurringPaymentWebhook(mp);
    if (recurring) return NextResponse.json({ ok: true, type: "recurring_charge" });

    // Pagamento nosso, mas o registro ainda não existe (aviso chegou antes de gravarmos): pede nova tentativa.
    const reference = String((mp as { external_reference?: string | null }).external_reference || "");
    if (/^(activation|deposit)[:_]/.test(reference)) {
      return NextResponse.json({ ok: false, error: "payment_not_recorded_yet" }, { status: 503 });
    }

    return NextResponse.json({ ok: true, ignored: "payment_not_found" });
  } catch (error) {
    console.error("mercadopago webhook", error);
    // 500 faz o Mercado Pago repetir o aviso mais tarde.
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "webhook_error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, service: "mercadopago-webhook" });
}
