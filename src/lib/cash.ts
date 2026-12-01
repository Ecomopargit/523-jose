import type { DocumentData } from "firebase-admin/firestore";

import { adminDb } from "@/lib/firebase-admin";
import type { CashMonth, CashResponse, MercadoPagoBalance } from "@/lib/cash-types";

const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const round = (value: number) => Math.round(value * 100) / 100;

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const maybe = value as { toDate?: () => Date };
  return typeof maybe.toDate === "function" ? maybe.toDate() : null;
}

const monthKey = (date: Date | null) =>
  date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}` : "";

/** Lê o saldo da conta Mercado Pago (somente leitura). Nem toda conta/credencial permite. */
async function readMercadoPagoBalance(): Promise<{ balance: MercadoPagoBalance | null; note: string }> {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  if (!token) return { balance: null, note: "Credencial do Mercado Pago não configurada." };
  const headers = { Authorization: `Bearer ${token}` };
  try {
    const me = await fetch("https://api.mercadopago.com/users/me", { headers, signal: AbortSignal.timeout(8000) });
    if (!me.ok) return { balance: null, note: "Não foi possível identificar a conta Mercado Pago." };
    const { id } = (await me.json()) as { id?: number };
    if (!id) return { balance: null, note: "Conta Mercado Pago sem identificação." };
    const response = await fetch(`https://api.mercadopago.com/users/${id}/mercadopago_account/balance`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return {
        balance: null,
        note: "O Mercado Pago não liberou a consulta de saldo para esta credencial. Confira o saldo no app do Mercado Pago.",
      };
    }
    const data = (await response.json()) as {
      available_balance?: number;
      unavailable_balance?: number;
      total_amount?: number;
    };
    const available = num(data.available_balance);
    const unavailable = num(data.unavailable_balance);
    return { balance: { available, unavailable, total: num(data.total_amount) || available + unavailable }, note: "" };
  } catch {
    return { balance: null, note: "Não foi possível consultar o Mercado Pago agora." };
  }
}

export async function buildCash(): Promise<CashResponse> {
  const approved = (collection: string) =>
    adminDb.collection(collection).where("status", "==", "approved").select("amount", "approvedAt", "createdAt").get();

  const [activations, deposits, recurring, withdrawals, credits, users, mp] = await Promise.all([
    approved("activationPayments"),
    approved("depositPayments"),
    approved("recurringCharges"),
    adminDb.collection("withdrawals").select("value", "status", "updatedAt", "requestedAt").get(),
    adminDb.collection("creditRequests").select("value", "status", "decidedAt", "requestedAt").get(),
    adminDb.collection("users").select("saldoDisponivel", "saldoBonus").get(),
    readMercadoPagoBalance(),
  ]);

  const months = new Map<string, CashMonth>();
  const bucket = (date: Date | null) => {
    const key = monthKey(date);
    if (!key) return null;
    let entry = months.get(key);
    if (!entry) {
      entry = { month: key, entradas: 0, saques: 0, creditos: 0 };
      months.set(key, entry);
    }
    return entry;
  };

  let entradas = 0;
  for (const doc of [...activations.docs, ...deposits.docs, ...recurring.docs]) {
    const data: DocumentData = doc.data();
    const amount = num(data.amount);
    entradas += amount;
    const entry = bucket(toDate(data.approvedAt) ?? toDate(data.createdAt));
    if (entry) entry.entradas += amount;
  }

  let saquesPagos = 0;
  let saquesReservados = 0;
  for (const doc of withdrawals.docs) {
    const data = doc.data();
    const value = num(data.value);
    if (data.status === "pago") {
      saquesPagos += value;
      const entry = bucket(toDate(data.updatedAt) ?? toDate(data.requestedAt));
      if (entry) entry.saques += value;
    } else if (data.status === "solicitado" || data.status === "processando") {
      saquesReservados += value;
    }
  }

  let creditosLiberados = 0;
  let creditosReservados = 0;
  for (const doc of credits.docs) {
    const data = doc.data();
    const value = num(data.value);
    if (data.status === "liberado") {
      creditosLiberados += value;
      const entry = bucket(toDate(data.decidedAt) ?? toDate(data.requestedAt));
      if (entry) entry.creditos += value;
    } else if (data.status === "aprovado") {
      creditosReservados += value;
    }
  }

  const devidoAosAssociados = users.docs.reduce(
    (sum, doc) => sum + num(doc.data().saldoDisponivel) + num(doc.data().saldoBonus),
    0,
  );

  const meses = [...months.values()]
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, 12)
    .map((entry) => ({
      month: entry.month,
      entradas: round(entry.entradas),
      saques: round(entry.saques),
      creditos: round(entry.creditos),
    }));

  return {
    entradas: round(entradas),
    saquesPagos: round(saquesPagos),
    creditosLiberados: round(creditosLiberados),
    saldoCalculado: round(entradas - saquesPagos - creditosLiberados),
    reservado: { saques: round(saquesReservados), creditos: round(creditosReservados) },
    devidoAosAssociados: round(devidoAosAssociados),
    mercadoPago: mp.balance,
    mercadoPagoNote: mp.note,
    meses,
    generatedAt: new Date().toISOString(),
  };
}
