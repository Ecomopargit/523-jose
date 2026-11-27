import { call } from "./api";

/** Pede ao servidor para conferir os PIX recentes do associado. Silencioso: nunca lança. */
export async function reconcilePayments() {
  try {
    const data = await call<{ approved?: number }>(
      "/api/payments/reconcile",
      { method: "POST", body: JSON.stringify({}) },
      "Não foi possível conferir os pagamentos.",
    );
    return { approved: Number(data.approved || 0) };
  } catch {
    return { approved: 0 };
  }
}
