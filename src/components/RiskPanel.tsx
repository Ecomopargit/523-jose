import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { RISK_LEVEL_LABEL, type RiskAssessment, type RiskFlag } from "@/lib/risk-types";

const LEVEL_STYLE = {
  baixo: "border-green-200 bg-green-50 text-green-800",
  medio: "border-amber-200 bg-amber-50 text-amber-700",
  alto: "border-brick-100 bg-brick-100/60 text-brick-600",
} as const;

const FLAG_DOT: Record<RiskFlag["severity"], string> = {
  info: "bg-ink-faint",
  warn: "bg-amber-500",
  high: "bg-brick-600",
};

export function RiskBadge({ level }: { level: RiskAssessment["level"] }) {
  const Icon = level === "baixo" ? CheckCircle2 : level === "medio" ? AlertTriangle : ShieldAlert;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${LEVEL_STYLE[level]}`}>
      <Icon className="h-3 w-3" />
      {RISK_LEVEL_LABEL[level]}
    </span>
  );
}

/** Sinais de risco do cadastro (localização × cidade, documentos, repetições). */
export default function RiskPanel({ risk }: { risk: RiskAssessment }) {
  return (
    <div className={`rounded-2xl border p-4 ${LEVEL_STYLE[risk.level]}`}>
      <div className="flex items-center justify-between gap-3">
        <RiskBadge level={risk.level} />
        {risk.cityDistanceKm !== null ? (
          <span className="text-[11px] text-ink-soft">{risk.cityDistanceKm} km do centro da cidade informada</span>
        ) : null}
      </div>
      {risk.flags.length === 0 ? (
        <p className="mt-2 text-xs text-ink-soft">Nenhum sinal de alerta encontrado nas verificações automáticas.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {risk.flags.map((flag) => (
            <li key={`${flag.code}-${flag.message}`} className="flex items-start gap-2 text-xs text-ink">
              <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${FLAG_DOT[flag.severity]}`} />
              {flag.message}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[10.5px] text-ink-faint">
        Verificação automática de apoio. A decisão continua sendo do admin.
        {risk.geocodePending ? " A cidade ainda não pôde ser comparada com a localização." : ""}
      </p>
    </div>
  );
}
