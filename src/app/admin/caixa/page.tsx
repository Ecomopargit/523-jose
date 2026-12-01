"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, FileSpreadsheet, Landmark, LoaderCircle, Scale, Users, Wallet } from "lucide-react";

import AdminShell from "@/components/AdminShell";
import { adminGet } from "@/lib/admin-client";
import type { CashResponse } from "@/lib/cash-types";
import { downloadCsv } from "@/lib/csv";
import { brl } from "@/lib/dashboard-meta";

const monthLabel = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return new Date(year!, (month ?? 1) - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
};

export default function CaixaPage() {
  const [data, setData] = useState<CashResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    adminGet<CashResponse>("/api/admin/cash", "Não foi possível montar o caixa.")
      .then((result) => active && setData(result))
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Erro ao carregar."));
    return () => {
      active = false;
    };
  }, []);

  const real = data?.mercadoPago ?? null;
  const gap = real && data ? Math.round((real.available - data.saldoCalculado) * 100) / 100 : null;
  const coverage = real && data ? Math.round((real.available - data.devidoAosAssociados) * 100) / 100 : null;

  const cards = data
    ? [
        { label: "Entrou", value: brl(data.entradas), note: "PIX confirmados (ativação, depósito, recorrência)", icon: ArrowDownToLine },
        { label: "Saiu", value: brl(data.saquesPagos + data.creditosLiberados), note: `Saques ${brl(data.saquesPagos)} · Créditos ${brl(data.creditosLiberados)}`, icon: ArrowUpFromLine },
        { label: "Saldo calculado", value: brl(data.saldoCalculado), note: "Entrou − saiu (antes das taxas do Mercado Pago)", icon: Scale },
        { label: "Saldo no Mercado Pago", value: real ? brl(real.available) : "Indisponível", note: real ? `A liberar: ${brl(real.unavailable)}` : data.mercadoPagoNote, icon: Landmark },
        { label: "Devido aos associados", value: brl(data.devidoAosAssociados), note: "Soma dos saldos sacáveis (disponível + bônus)", icon: Users },
        { label: "Pedidos em aberto", value: brl(data.reservado.saques + data.reservado.creditos), note: `Saques ${brl(data.reservado.saques)} · Créditos aprovados ${brl(data.reservado.creditos)}`, icon: Wallet },
      ]
    : [];

  function exportSheet() {
    if (!data) return;
    downloadCsv(
      `caixa-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Mês", "Entradas (R$)", "Saques pagos (R$)", "Créditos liberados (R$)", "Resultado (R$)"],
      data.meses.map((m) => [monthLabel(m.month), m.entradas, m.saques, m.creditos, Math.round((m.entradas - m.saques - m.creditos) * 100) / 100]),
    );
  }

  return (
    <AdminShell title="Caixa" subtitle="Entrou × saiu × saldo no Mercado Pago">
      {error ? (
        <div role="alert" className="rounded-2xl border border-brick-100 bg-brick-100/50 p-4 text-sm text-brick-600">{error}</div>
      ) : !data ? (
        <div className="card flex min-h-60 items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-green-700" /><span className="ml-2 text-sm text-ink-soft">Calculando o caixa...</span></div>
      ) : (
        <>
          <section className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <div key={card.label} className="admin-metric">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{card.label}</p>
                    <p className="mt-2 font-display text-xl font-semibold tracking-tight text-ink">{card.value}</p>
                    <p className="mt-1 text-[11px] text-ink-soft">{card.note}</p>
                  </div>
                  <span className="admin-metric-icon"><card.icon className="h-4 w-4" /></span>
                </div>
              </div>
            ))}
          </section>

          {real && gap !== null && coverage !== null ? (
            <section className="card mb-5 space-y-2 p-5 text-sm">
              <p className="font-display font-semibold">Conferência</p>
              <p className="text-ink-soft">
                Diferença entre o saldo real e o calculado: <strong className={gap < 0 ? "text-brick-600" : "text-green-700"}>{brl(gap)}</strong>.
                {" "}Valores negativos costumam ser taxas do Mercado Pago ou PIX feitos fora do sistema.
              </p>
              <p className="text-ink-soft">
                Saldo real menos o que os associados podem sacar: <strong className={coverage < 0 ? "text-brick-600" : "text-green-700"}>{brl(coverage)}</strong>
                {coverage < 0 ? " — o caixa não cobre todos os saldos hoje." : " — o caixa cobre os saldos dos associados."}
              </p>
            </section>
          ) : null}

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
              <p className="font-display font-semibold">Por mês</p>
              <button type="button" onClick={exportSheet} className="btn-outline btn-md"><FileSpreadsheet className="h-4 w-4" />Exportar planilha</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead className="admin-table-head"><tr>{["Mês", "Entradas", "Saques pagos", "Créditos liberados", "Resultado"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {data.meses.map((m) => {
                    const result = Math.round((m.entradas - m.saques - m.creditos) * 100) / 100;
                    return (
                      <tr key={m.month} className="admin-table-row">
                        <td className="text-sm font-semibold capitalize">{monthLabel(m.month)}</td>
                        <td className="font-mono-num text-sm text-green-700">{brl(m.entradas)}</td>
                        <td className="font-mono-num text-sm">{brl(m.saques)}</td>
                        <td className="font-mono-num text-sm">{brl(m.creditos)}</td>
                        <td className={`font-mono-num text-sm font-semibold ${result < 0 ? "text-brick-600" : "text-green-800"}`}>{brl(result)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="border-t border-line-soft px-4 py-3 text-[11px] text-ink-faint">
              Atualizado em {new Date(data.generatedAt).toLocaleString("pt-BR")}. O saldo real vem do Mercado Pago quando a conta permite a consulta.
            </p>
          </div>
        </>
      )}
    </AdminShell>
  );
}
