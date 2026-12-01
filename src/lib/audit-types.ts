/** Tipos do histórico de decisões do admin (sem dependências de servidor). */

export type AuditType = "credito" | "saque";
export type AuditAction = "aprovar" | "liberar" | "recusar" | "processando" | "pago" | "rejeitado";

export type AuditEntry = {
  id: string;
  type: AuditType;
  refId: string;
  memberId: string;
  memberName: string;
  value: number;
  action: AuditAction;
  adminId: string;
  adminName: string;
  note: string;
  /** ISO */
  at: string;
};

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  aprovar: "Aprovou",
  liberar: "Liberou (PIX enviado)",
  recusar: "Recusou",
  processando: "Iniciou o processamento",
  pago: "Pagou",
  rejeitado: "Rejeitou",
};
