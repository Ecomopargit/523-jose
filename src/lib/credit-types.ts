import type { MemberLocation } from "@/lib/location-types";
import type { RiskAssessment } from "@/lib/risk-types";

/** Tipos e regras do crédito (sem dependências de servidor, usável no navegador). */

/** Valor máximo que um associado pode solicitar por pedido. */
export const CREDIT_MAX = 500;
/** Valor mínimo por pedido. */
export const CREDIT_MIN = 10;
/** Carência: dias desde a ativação do cadastro para poder pedir crédito. */
export const CREDIT_GRACE_DAYS = 30;

/** Exige CNH ou RG enviado para poder solicitar crédito (o admin precisa ver o documento). */
export const CREDIT_REQUIRES_IDENTITY = true;

/** Exige a localização do associado para pedir crédito (o admin valida o ponto no mapa). */
export const CREDIT_REQUIRES_LOCATION = true;

export type CreditStatus = "solicitado" | "aprovado" | "liberado" | "recusado";

export const CREDIT_STATUS_LABEL: Record<CreditStatus, string> = {
  solicitado: "Em análise",
  aprovado: "Aprovado",
  liberado: "Liberado",
  recusado: "Recusado",
};

/** Pedidos que ainda não foram concluídos (bloqueiam um novo pedido). */
export const CREDIT_OPEN_STATUSES: CreditStatus[] = ["solicitado", "aprovado"];

export type CreditRequest = {
  id: string;
  memberId: string;
  memberName: string;
  memberCpf: string;
  memberEmail: string;
  value: number;
  pixKey: string;
  /** Motivo informado pelo associado. */
  reason: string;
  status: CreditStatus;
  /** ISO */
  requestedAt: string;
  /** ISO da última decisão do admin (vazio enquanto em análise). */
  decidedAt: string;
  decidedByName: string;
  adminNote: string;
  /** Localização do associado no momento do pedido (null em pedidos antigos). */
  location: MemberLocation | null;
};

export type CreditEligibility = {
  eligible: boolean;
  /** Motivos de bloqueio, prontos para exibir. */
  reasons: string[];
  max: number;
  min: number;
  graceDays: number;
  /** Dias desde a ativação (ou cadastro); null se nunca ativou. */
  daysSinceActivation: number | null;
  /** Pedido em aberto, se houver. */
  openRequestId: string | null;
  /** O associado já enviou CNH ou RG. */
  hasIdentityDocument: boolean;
  /** O associado já informou a localização. */
  hasLocation: boolean;
};

/** Visão resumida do associado para o admin analisar o pedido. */
export type CreditMemberSnapshot = {
  id: string;
  nome: string;
  cpf: string;
  email: string;
  telefone: string;
  cidade: string;
  estado: string;
  /** Status operacional já calculado (ativo, inadimplente...). */
  status: string;
  createdAt: string;
  activatedAt: string;
  activeUntil: string;
  saldoDisponivel: number;
  saldoBonus: number;
  depositosCount: number;
  notasAdmin: string;
  /** Localização atual salva no cadastro do associado. */
  location: MemberLocation | null;
};

export type CreditListResponse = {
  items: CreditRequest[];
  eligibility?: CreditEligibility;
  member?: CreditMemberSnapshot;
  /** Análise de risco do cadastro (só para o admin). */
  risk?: RiskAssessment;
};

export type CreditAction = "aprovar" | "recusar" | "liberar";
