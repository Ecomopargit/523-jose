import { auth } from "./firebase";

export type MovementKind = "ativacao" | "deposito" | "recorrencia" | "saque" | "bonus" | "credito";

export type Movement = {
  id: string;
  kind: MovementKind;
  direction: "entrada" | "saida";
  amount: number;
  status: "confirmado" | "pendente" | "recusado";
  statusLabel: string;
  title: string;
  detail: string;
  date: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
};

export type MovementsSummary = {
  entradas: number;
  saques: number;
  bonus: number;
  emAnalise: number;
};

export type MovementsResponse = {
  items: Movement[];
  summary: MovementsSummary;
  availableToWithdraw: number | null;
};

function apiBase() {
  const url = (process.env.EXPO_PUBLIC_API_URL || "https://ecomopar-523.netlify.app").trim();
  return url.replace(/\/$/, "");
}

/**
 * Histórico do próprio associado. Quando quem chama é admin, aceita `memberId`
 * (um associado) ou `all` (as movimentações mais recentes de todos).
 */
export async function fetchMovements(options: { memberId?: string; all?: boolean } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("Faça login para continuar.");
  const params = new URLSearchParams();
  if (options.all) {
    params.set("scope", "all");
    params.set("limit", "300");
  }
  if (options.memberId) params.set("memberId", options.memberId);
  const query = params.toString() ? `?${params.toString()}` : "";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${apiBase()}/api/movements${query}`, {
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as Partial<MovementsResponse> & {
      error?: string;
    };
    if (!response.ok || !data.items) {
      throw new Error(data.error || "Não foi possível carregar as movimentações.");
    }
    return data as MovementsResponse;
  } catch (error) {
    if ((error as { name?: string }).name === "AbortError") {
      throw new Error("O servidor demorou para responder. Tente novamente.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
