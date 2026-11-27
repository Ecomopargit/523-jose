import { createHash, timingSafeEqual } from "crypto";

import { ACTIVATION_COLLECTION } from "@/lib/activation-constants";
import { getActivationPayment, syncActivationPaymentStatus } from "@/lib/activation-payments";
import { DEPOSIT_COLLECTION, getDeposit, syncDeposit } from "@/lib/deposit-payments";
import { adminDb } from "@/lib/firebase-admin";

/**
 * Rede de segurança dos PIX: consulta o Mercado Pago (fonte da verdade) e credita o que o webhook
 * não entregou. É idempotente: pagamento já aprovado nunca é creditado duas vezes.
 */

/** PIX ainda "pending" no nosso banco é conferido por até 72h. */
const PENDING_WINDOW_MS = 72 * 60 * 60 * 1000;
/** Expirado/cancelado/recusado só é reconferido por pouco tempo (pagou no limite, ou trocou de PIX). */
const SETTLED_WINDOW_MS = 2 * 60 * 60 * 1000;
const CONCURRENCY = 4;

export type ReconcileSummary = {
  checked: number;
  approved: number;
  failed: number;
  skippedByBudget: number;
};

type Candidate = { kind: "activation" | "deposit"; id: string; createdAt: string };

async function listCandidates(memberId?: string): Promise<Candidate[]> {
  const now = Date.now();
  const cutoffIso = new Date(now - PENDING_WINDOW_MS).toISOString();
  const found: Candidate[] = [];

  for (const [collection, kind] of [
    [ACTIVATION_COLLECTION, "activation"],
    [DEPOSIT_COLLECTION, "deposit"],
  ] as const) {
    // Um único filtro por consulta (não exige índice composto); o resto é filtrado em memória.
    const base = adminDb.collection(collection);
    const snap = memberId
      ? await base.where("memberId", "==", memberId).get()
      : await base.where("createdAt", ">=", cutoffIso).limit(600).get();

    for (const doc of snap.docs) {
      const data = doc.data();
      const status = String(data.status || "pending");
      const createdAt = String(data.createdAt || "");
      const age = now - new Date(createdAt).getTime();
      if (status === "approved" || !data.mpPaymentId || !Number.isFinite(age)) continue;
      const window = status === "pending" ? PENDING_WINDOW_MS : SETTLED_WINDOW_MS;
      if (age > window) continue;
      found.push({ kind, id: doc.id, createdAt });
    }
  }

  // Mais recentes primeiro: quem acabou de pagar é atendido antes se o tempo acabar.
  return found.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

async function syncOne(candidate: Candidate) {
  if (candidate.kind === "activation") {
    const payment = await getActivationPayment(candidate.id);
    if (!payment || payment.status === "approved") return false;
    return (await syncActivationPaymentStatus(payment)).status === "approved";
  }
  const deposit = await getDeposit(candidate.id);
  if (!deposit || deposit.status === "approved") return false;
  return (await syncDeposit(deposit)).status === "approved";
}

/**
 * Confere os PIX recentes (de um associado, ou de todos) e credita os aprovados.
 * `budgetMs` limita o tempo para caber no limite de execução da função.
 */
export async function reconcilePayments(options: { memberId?: string; budgetMs?: number } = {}): Promise<ReconcileSummary> {
  const deadline = Date.now() + (options.budgetMs ?? 8000);
  const queue = await listCandidates(options.memberId);
  const summary: ReconcileSummary = { checked: 0, approved: 0, failed: 0, skippedByBudget: 0 };

  async function worker() {
    for (;;) {
      if (Date.now() > deadline) {
        summary.skippedByBudget += queue.length;
        queue.length = 0;
        return;
      }
      const next = queue.shift();
      if (!next) return;
      try {
        summary.checked += 1;
        if (await syncOne(next)) summary.approved += 1;
      } catch (error) {
        summary.failed += 1;
        console.error("reconcile", next.kind, next.id, error instanceof Error ? error.message : error);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return summary;
}

/**
 * Segredo da rotina agendada. Usa `CRON_SECRET` se existir; senão deriva do token do Mercado Pago,
 * que a função agendada e a API já compartilham, para funcionar sem configurar nada novo.
 */
export function cronSecret() {
  const explicit = process.env.CRON_SECRET?.trim();
  if (explicit) return explicit;
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  return token ? createHash("sha256").update(`reconcile:${token}`).digest("hex") : "";
}

export function isValidCronRequest(authorization: string | null) {
  const secret = cronSecret();
  const provided = authorization?.replace(/^Bearer\s+/i, "").trim() || "";
  if (!secret || !provided) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}
