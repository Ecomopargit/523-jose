/** Painel de caixa (sem dependências de servidor). */

export type CashMonth = {
  /** AAAA-MM */
  month: string;
  entradas: number;
  saques: number;
  creditos: number;
};

export type MercadoPagoBalance = {
  available: number;
  unavailable: number;
  total: number;
};

export type CashResponse = {
  /** PIX confirmados (ativação, depósito e recorrência). */
  entradas: number;
  /** Saques já pagos aos associados. */
  saquesPagos: number;
  /** Créditos já liberados (PIX enviado). */
  creditosLiberados: number;
  /** entradas − saquesPagos − creditosLiberados. */
  saldoCalculado: number;
  /** Saques em análise/processamento + créditos aprovados e ainda não pagos. */
  reservado: { saques: number; creditos: number };
  /** Soma dos saldos (disponível + bônus) que os associados têm direito a sacar. */
  devidoAosAssociados: number;
  /** Saldo real da conta Mercado Pago (null quando a API não permitiu a leitura). */
  mercadoPago: MercadoPagoBalance | null;
  mercadoPagoNote: string;
  meses: CashMonth[];
  generatedAt: string;
};
