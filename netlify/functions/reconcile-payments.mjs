import { createHash } from "node:crypto";

/**
 * Rotina agendada (a cada 5 min): chama /api/cron/reconcile, que confere no Mercado Pago os PIX
 * recentes e credita o que o webhook não entregou. Só roda no deploy de produção.
 */
export default async () => {
  const base = (process.env.URL || process.env.NEXT_PUBLIC_SITE_URL || "https://ecomopar-523.netlify.app").replace(/\/$/, "");
  const token = (process.env.MERCADOPAGO_ACCESS_TOKEN || "").trim();
  // Mesma regra de src/lib/payment-reconcile.ts (cronSecret).
  const secret = (process.env.CRON_SECRET || "").trim() || (token ? createHash("sha256").update(`reconcile:${token}`).digest("hex") : "");

  const response = await fetch(`${base}/api/cron/reconcile`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  });
  const text = await response.text();
  console.log("reconcile-payments", response.status, text.slice(0, 300));
};

export const config = { schedule: "*/5 * * * *" };
