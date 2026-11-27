import { ACTIVATION_AMOUNT } from "@/lib/activation-constants";

export type MemberStatus = "pendente" | "ativo" | "inadimplente" | "bloqueado";

export const COVERAGE_DAY_MS = 24 * 60 * 60 * 1000;

type StatusInput = {
  status?: string | null;
  lastDepositAt?: string | null;
  activatedAt?: string | null;
  /** Momento exato (ISO) em que a ativação expira. Cada R$ 7 pago soma 24h. */
  activeUntil?: string | null;
  /** Legado: último dia civil (YYYY-MM-DD, Brasília) coberto. */
  coverageUntilDate?: string | null;
};

/** Data civil no fuso de Brasília (YYYY-MM-DD). */
export function brasiliaDateKey(value: Date | string | null | undefined = new Date()) {
  const date = value instanceof Date ? value : value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Quantos dias de ativação o valor do PIX cobre (R$ 7 = 24h). */
export function coverageDaysFromAmount(amount: number) {
  const cents = Math.round(Number(amount) * 100);
  const dayCents = Math.round(ACTIVATION_AMOUNT * 100);
  if (!Number.isFinite(cents) || cents <= 0 || dayCents <= 0) return 1;
  return Math.max(1, Math.floor(cents / dayCents));
}

function parseDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Momento em que a ativação do associado expira.
 * - `activeUntil` (novo, janela de 24h corridas)
 * - `coverageUntilDate` (legado): vale até o fim desse dia em Brasília
 * - sem nenhum dos dois: 24h após o último depósito / ativação
 */
export function coverageEndsAt(
  input: Pick<StatusInput, "activeUntil" | "coverageUntilDate" | "lastDepositAt" | "activatedAt">,
) {
  const activeUntil = parseDate(input.activeUntil);
  if (activeUntil) return activeUntil;

  if (input.coverageUntilDate) {
    const endOfDay = parseDate(`${input.coverageUntilDate}T23:59:59.999-03:00`);
    if (endOfDay) return endOfDay;
  }

  const reference = parseDate(input.lastDepositAt) ?? parseDate(input.activatedAt);
  return reference ? new Date(reference.getTime() + COVERAGE_DAY_MS) : null;
}

/**
 * Novo vencimento após um pagamento aprovado.
 * Soma `days` × 24h ao que ainda restar; se já venceu, conta a partir de agora.
 * Ex.: restam 5h + R$ 7 → 29h. Venceu ontem + R$ 49 → 7 dias a partir de agora.
 */
export function extendActiveUntil(currentEndsAt: Date | null, days: number, now = new Date()) {
  const safeDays = Math.max(1, Math.floor(days));
  const base = currentEndsAt && currentEndsAt.getTime() > now.getTime() ? currentEndsAt : now;
  return new Date(base.getTime() + safeDays * COVERAGE_DAY_MS).toISOString();
}

export function hasActiveCoverage(
  input: Pick<StatusInput, "activeUntil" | "coverageUntilDate" | "lastDepositAt" | "activatedAt">,
  now = new Date(),
) {
  const endsAt = coverageEndsAt(input);
  return Boolean(endsAt && endsAt.getTime() > now.getTime());
}

/** Dias (arredondados para cima) que ainda restam de cobertura. */
export function remainingCoverageDays(
  input: Pick<StatusInput, "activeUntil" | "coverageUntilDate" | "lastDepositAt" | "activatedAt">,
  now = new Date(),
) {
  const endsAt = coverageEndsAt(input);
  if (!endsAt || endsAt.getTime() <= now.getTime()) return 0;
  return Math.ceil((endsAt.getTime() - now.getTime()) / COVERAGE_DAY_MS);
}

/** Texto curto do tempo restante, ex.: "5h restantes" ou "3 dias restantes". */
export function coverageRemainingLabel(
  input: Pick<StatusInput, "activeUntil" | "coverageUntilDate" | "lastDepositAt" | "activatedAt">,
  now = new Date(),
) {
  const endsAt = coverageEndsAt(input);
  if (!endsAt || endsAt.getTime() <= now.getTime()) return "";
  const ms = endsAt.getTime() - now.getTime();
  if (ms >= COVERAGE_DAY_MS) {
    const days = Math.ceil(ms / COVERAGE_DAY_MS);
    return days === 1 ? "1 dia restante" : `${days} dias restantes`;
  }
  const hours = Math.max(1, Math.ceil(ms / (60 * 60 * 1000)));
  return `${hours}h restantes`;
}

export function isActivatedMemberStatus(status?: string | null) {
  return status === "ativo" || status === "inadimplente";
}

/** Cadastro já ativado e liberado para contribuir (mesmo se estiver vencido). */
export function canContributeDaily(status?: string | null) {
  return isActivatedMemberStatus(status);
}

/**
 * Status operacional do associado:
 * - pendente / bloqueado: permanece
 * - após ativação: ativo enquanto a janela de 24h (ou dias antecipados) não vencer;
 *   vencida sem novo pagamento → inadimplente; pagou de novo → volta a ativo
 */
export function effectiveMemberStatus(input: StatusInput): MemberStatus {
  const stored = (input.status as MemberStatus) || "pendente";
  if (stored === "bloqueado" || stored === "pendente") return stored;
  if (!isActivatedMemberStatus(stored) && !input.activatedAt) return stored;
  return hasActiveCoverage(input) ? "ativo" : "inadimplente";
}

export function memberStatusLabel(status: MemberStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}
