import { auth } from "@/lib/firebase";
import type { MovementsResponse } from "@/lib/movements-types";

/**
 * Busca o histórico de movimentações.
 * - sem opções: as do próprio associado;
 * - `memberId`: de um associado específico (só admin);
 * - `all: true`: de todos os associados (só admin).
 */
export async function fetchMovements(options: { memberId?: string; all?: boolean; limit?: number } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Faça login para continuar.");
  const token = await user.getIdToken();

  const params = new URLSearchParams();
  if (options.all) params.set("scope", "all");
  if (options.memberId) params.set("memberId", options.memberId);
  if (options.limit) params.set("limit", String(options.limit));

  const response = await fetch(`/api/movements?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as Partial<MovementsResponse> & {
    error?: string;
  };
  if (!response.ok || !data.items) {
    throw new Error(data.error || "Não foi possível carregar as movimentações.");
  }
  return data as MovementsResponse;
}
