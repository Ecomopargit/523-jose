import { call } from "./api";
import type { MemberLocation } from "./location";

export const CREDIT_MAX = 500;
export const CREDIT_MIN = 10;
export const CREDIT_GRACE_DAYS = 30;

export type CreditStatus = "solicitado" | "aprovado" | "liberado" | "recusado";
export type CreditAction = "aprovar" | "recusar" | "liberar";

export const CREDIT_STATUS_LABEL: Record<CreditStatus, string> = {
  solicitado: "Em análise",
  aprovado: "Aprovado",
  liberado: "Liberado",
  recusado: "Recusado",
};

export type CreditRequest = {
  id: string;
  memberId: string;
  memberName: string;
  memberCpf: string;
  memberEmail: string;
  value: number;
  pixKey: string;
  reason: string;
  status: CreditStatus;
  requestedAt: string;
  decidedAt: string;
  decidedByName: string;
  adminNote: string;
  /** Localização do associado no momento do pedido (null em pedidos antigos). */
  location?: MemberLocation | null;
};

export type CreditEligibility = {
  eligible: boolean;
  reasons: string[];
  max: number;
  min: number;
  graceDays: number;
  daysSinceActivation: number | null;
  openRequestId: string | null;
  hasIdentityDocument: boolean;
  hasLocation?: boolean;
};

export type CreditMemberSnapshot = {
  id: string;
  nome: string;
  cpf: string;
  email: string;
  telefone: string;
  cidade: string;
  estado: string;
  status: string;
  createdAt: string;
  activatedAt: string;
  activeUntil: string;
  saldoDisponivel: number;
  saldoBonus: number;
  depositosCount: number;
  notasAdmin: string;
  location?: MemberLocation | null;
};

export type RiskFlag = { code: string; severity: "info" | "warn" | "high"; message: string };

/** Análise automática do cadastro (só para o admin). */
export type RiskAssessment = {
  level: "baixo" | "medio" | "alto";
  score: number;
  flags: RiskFlag[];
  cityDistanceKm: number | null;
  geocodePending: boolean;
};

export type CreditListResponse = {
  items: CreditRequest[];
  eligibility?: CreditEligibility;
  member?: CreditMemberSnapshot;
  risk?: RiskAssessment;
};

/** Próprios pedidos (associado) ou, para admin, `all` / `memberId`. */
export async function fetchCredits(options: { memberId?: string; all?: boolean } = {}) {
  const params = new URLSearchParams();
  if (options.all) params.set("scope", "all");
  if (options.memberId) params.set("memberId", options.memberId);
  const query = params.toString() ? `?${params.toString()}` : "";
  const data = await call<Partial<CreditListResponse>>(
    `/api/credit${query}`,
    {},
    "Não foi possível carregar os pedidos de crédito.",
  );
  return { ...data, items: data.items ?? [] } as CreditListResponse;
}

export async function requestCredit(input: { value: number; pixKey: string; reason?: string }) {
  await call<{ ok: boolean }>(
    "/api/credit",
    { method: "POST", body: JSON.stringify(input) },
    "Não foi possível registrar o pedido.",
  );
}

export async function decideCredit(id: string, action: CreditAction, adminNote = "") {
  const data = await call<{ item: CreditRequest }>(
    `/api/credit/${id}`,
    { method: "PATCH", body: JSON.stringify({ action, adminNote }) },
    "Não foi possível atualizar o pedido.",
  );
  return data.item;
}
