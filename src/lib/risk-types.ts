/** Tipos da análise de risco de cadastros (sem dependências de servidor). */

export type RiskLevel = "baixo" | "medio" | "alto";

export const RISK_LEVEL_LABEL: Record<RiskLevel, string> = {
  baixo: "Risco baixo",
  medio: "Atenção",
  alto: "Risco alto",
};

export type RiskFlag = {
  code: string;
  severity: "info" | "warn" | "high";
  message: string;
};

export type RiskAssessment = {
  memberId: string;
  memberName: string;
  level: RiskLevel;
  score: number;
  flags: RiskFlag[];
  /** Distância entre a localização e o centro da cidade informada (km); null se não deu para calcular. */
  cityDistanceKm: number | null;
  /** A cidade ainda não foi geocodificada (limite de consultas por chamada). */
  geocodePending: boolean;
};

export type RiskListResponse = {
  items: RiskAssessment[];
  /** Quantidade de associados cuja cidade ainda precisa ser consultada (chame de novo). */
  pending: number;
  total: number;
};
