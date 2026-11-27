import { auth } from "@/lib/firebase";
import type { CreditAction, CreditListResponse, CreditRequest } from "@/lib/credit-types";

async function authHeaders() {
  const user = auth.currentUser;
  if (!user) throw new Error("Faça login para continuar.");
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

async function parse<T>(response: Response, fallback: string) {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}

/**
 * Pedidos de crédito.
 * - sem opções: os do próprio associado (com elegibilidade);
 * - `memberId`: de um associado (só admin, com dados do associado);
 * - `all: true`: de todos os associados (só admin).
 */
export async function fetchCredits(options: { memberId?: string; all?: boolean } = {}) {
  const params = new URLSearchParams();
  if (options.all) params.set("scope", "all");
  if (options.memberId) params.set("memberId", options.memberId);
  const response = await fetch(`/api/credit?${params.toString()}`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  const data = await parse<Partial<CreditListResponse>>(
    response,
    "Não foi possível carregar os pedidos de crédito.",
  );
  return { ...data, items: data.items ?? [] } as CreditListResponse;
}

export async function requestCredit(input: { value: number; pixKey: string; reason?: string }) {
  try {
    const response = await fetch("/api/credit", {
      method: "POST",
      headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    await parse<{ ok: boolean }>(response, "Não foi possível registrar o pedido.");
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Não foi possível registrar o pedido.",
    };
  }
}

export async function decideCredit(id: string, action: CreditAction, adminNote = "") {
  try {
    const response = await fetch(`/api/credit/${id}`, {
      method: "PATCH",
      headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ action, adminNote }),
    });
    const data = await parse<{ item: CreditRequest }>(response, "Não foi possível atualizar o pedido.");
    return { ok: true as const, item: data.item };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Não foi possível atualizar o pedido.",
    };
  }
}
