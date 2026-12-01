"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";

import AdminShell from "@/components/AdminShell";
import RiskPanel, { RiskBadge } from "@/components/RiskPanel";
import { adminGet } from "@/lib/admin-client";
import type { RiskAssessment, RiskListResponse } from "@/lib/risk-types";

const MAX_ROUNDS = 8;

export default function RiscosPage() {
  const [items, setItems] = useState<RiskAssessment[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // A comparação com a cidade consulta o mapa aos poucos; repete até completar.
    (async () => {
      for (let round = 0; round < MAX_ROUNDS && active; round += 1) {
        const result = await adminGet<RiskListResponse>("/api/admin/risk", "Não foi possível analisar os cadastros.");
        if (!active) return;
        setItems(result.items);
        setTotal(result.total);
        setPending(result.pending);
        if (result.pending === 0) return;
      }
    })().catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : "Erro ao analisar.");
    });
    return () => {
      active = false;
    };
  }, []);

  const high = items?.filter((item) => item.level === "alto").length ?? 0;

  return (
    <AdminShell title="Cadastros suspeitos" subtitle="Localização × cidade informada, documentos e dados repetidos">
      {error ? (
        <div role="alert" className="rounded-2xl border border-brick-100 bg-brick-100/50 p-4 text-sm text-brick-600">{error}</div>
      ) : !items ? (
        <div className="card flex min-h-60 items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-green-700" /><span className="ml-2 text-sm text-ink-soft">Analisando cadastros...</span></div>
      ) : (
        <>
          <section className="mb-5 grid grid-cols-3 gap-3">
            <div className="admin-metric"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Analisados</p><p className="mt-2 font-display text-xl font-semibold">{total}</p></div>
            <div className="admin-metric"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Risco alto</p><p className="mt-2 font-display text-xl font-semibold text-brick-600">{high}</p></div>
            <div className="admin-metric"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Em atenção</p><p className="mt-2 font-display text-xl font-semibold text-amber-600">{items.length - high}</p></div>
          </section>
          {pending > 0 ? (
            <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-ink-soft">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />Ainda comparando {pending} cadastro(s) com a cidade informada...
            </p>
          ) : null}
          {items.length === 0 ? (
            <div className="card flex min-h-64 flex-col items-center justify-center p-8 text-center">
              <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-green-100"><ShieldCheck className="h-5 w-5 text-green-700" /></span>
              <h2 className="font-display font-semibold">Nenhum cadastro suspeito</h2>
              <p className="mt-1 max-w-sm text-sm text-ink-soft">Nenhum sinal de alerta foi encontrado nas verificações automáticas.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <li key={item.memberId} className="card p-4">
                  <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpenId(openId === item.memberId ? null : item.memberId)}>
                    <span>
                      <span className="block font-semibold text-ink">{item.memberName}</span>
                      <span className="mt-0.5 block text-xs text-ink-faint">{item.flags.length} sinal(is) de alerta</span>
                    </span>
                    <RiskBadge level={item.level} />
                  </button>
                  {openId === item.memberId ? (
                    <div className="mt-3 space-y-3">
                      <RiskPanel risk={item} />
                      <Link href={`/admin/movimentacoes?membro=${item.memberId}`} className="text-xs font-semibold text-green-700 hover:underline">Ver movimentações do associado</Link>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </AdminShell>
  );
}
