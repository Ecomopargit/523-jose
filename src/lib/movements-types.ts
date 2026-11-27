/** Tipos e rótulos do histórico de movimentações (sem dependências de servidor). */

export type MovementKind = "ativacao" | "deposito" | "recorrencia" | "saque" | "bonus" | "credito";
export type MovementStatus = "confirmado" | "pendente" | "recusado";

export type Movement = {
  id: string;
  kind: MovementKind;
  direction: "entrada" | "saida";
  /** Valor da operação em reais. */
  amount: number;
  status: MovementStatus;
  statusLabel: string;
  title: string;
  detail: string;
  /** Data da operação (ISO). */
  date: string;
  memberId: string;
  memberName: string;
  memberEmail: string;
};

export type MovementsSummary = {
  /** Total de PIX confirmados (ativação, depósito e recorrência). */
  entradas: number;
  /** Total de saques já pagos. */
  saques: number;
  /** Total de bônus de indicação recebidos. */
  bonus: number;
  /** Saques solicitados que ainda não foram pagos nem rejeitados. */
  emAnalise: number;
};

export type MovementsResponse = {
  items: Movement[];
  summary: MovementsSummary;
  /** Presente só quando a consulta é de um associado específico. */
  availableToWithdraw: number | null;
};

export const MOVEMENT_KIND_LABEL: Record<MovementKind, string> = {
  ativacao: "Ativação",
  deposito: "Depósito",
  recorrencia: "Recorrência",
  saque: "Saque",
  bonus: "Bônus",
  credito: "Crédito",
};
