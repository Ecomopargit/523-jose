"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Clock,
  Gift,
  HandCoins,
  LoaderCircle,
  QrCode,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import DashboardShell from "@/components/DashboardShell";
import { useMemberSession } from "@/hooks/useMemberSession";
import { brl } from "@/lib/dashboard-meta";
import { fetchMovements } from "@/lib/movements-client";
import type { Movement, MovementKind, MovementsResponse } from "@/lib/movements-types";

type Filter = "todos" | "entradas" | "saques" | "bonus" | "credito";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "todos", label: "Tudo" },
  { id: "entradas", label: "Depósitos" },
  { id: "saques", label: "Saques" },
  { id: "bonus", label: "Bônus" },
  { id: "credito", label: "Crédito" },
];

const KIND_ICON: Record<MovementKind, LucideIcon> = {
  ativacao: QrCode,
  deposito: QrCode,
  recorrencia: QrCode,
  saque: ArrowUpFromLine,
  bonus: Gift,
  credito: HandCoins,
};

function matches(item: Movement, filter: Filter) {
  if (filter === "todos") return true;
  if (filter === "saques") return item.kind === "saque";
  if (filter === "bonus") return item.kind === "bonus";
  if (filter === "credito") return item.kind === "credito";
  return item.direction === "entrada" && item.kind !== "bonus" && item.kind !== "credito";
}

function badgeClass(status: Movement["status"]) {
  if (status === "confirmado") return "badge-confirmado";
  if (status === "pendente") return "badge-pago";
  return "rounded-full bg-brick-100 px-2.5 py-1 text-[11px] font-semibold text-brick-600";
}

function formatDate(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR");
}

export default function ExtratoPage() {
  const { member, ready } = useMemberSession();
  const [data, setData] = useState<MovementsResponse | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("todos");

  useEffect(() => {
    if (!ready || !member?.id) return;
    let active = true;
    fetchMovements()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Não foi possível carregar o extrato.");
      });
    return () => {
      active = false;
    };
  }, [member?.id, ready]);

  const items = useMemo(
    () => (data?.items ?? []).filter((item) => matches(item, filter)),
    [data, filter],
  );
  const summary = data?.summary;

  const cards = [
    { label: "Total depositado", value: brl(summary?.entradas ?? 0), icon: ArrowDownToLine, tone: "text-ink" },
    { label: "Saques pagos", value: brl(summary?.saques ?? 0), icon: ArrowUpFromLine, tone: "text-ink" },
    { label: "Saques em análise", value: brl(summary?.emAnalise ?? 0), icon: Clock, tone: "text-amber-700" },
    { label: "Bônus recebidos", value: brl(summary?.bonus ?? 0), icon: Gift, tone: "text-green-700" },
  ];

  return (
    <DashboardShell showBack backHref="/dashboard">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6 animate-fade-up">
        {cards.map((card) => (
          <div key={card.label} className="stat-card">
            <div className="icon-badge"><card.icon /></div>
            <p className="text-xs text-ink-soft">{card.label}</p>
            <p className={`font-mono-num text-xl font-semibold mt-1 ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-line-soft flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold">Histórico de movimentações</h2>
            <p className="text-xs text-ink-soft mt-1">Depósitos, saques e bônus da sua conta</p>
          </div>
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-[#eef1ec] p-1">
            {FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setFilter(option.id)}
                className={`whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-semibold transition ${filter === option.id ? "bg-white text-green-800 shadow-sm" : "text-ink-soft hover:text-ink"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <p role="alert" className="p-8 text-center text-sm text-brick-600">{error}</p>
        ) : !data ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-ink-soft">
            <LoaderCircle className="h-4 w-4 animate-spin text-green-700" /> Carregando extrato...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-ink-soft">Nenhuma movimentação encontrada.</p>
            <Link href="/dashboard/pagamentos" className="btn-primary btn-md mt-4 inline-flex">Fazer um depósito</Link>
          </div>
        ) : (
          items.map((item) => {
            const Icon =
              item.status === "recusado" ? XCircle : item.status === "pendente" ? Clock : KIND_ICON[item.kind] ?? CheckCircle2;
            const outgoing = item.direction === "saida";
            return (
              <div key={item.id} className="txn-row border-t border-line-soft first:border-t-0">
                <div className="icon-badge mb-0 w-9 h-9"><Icon className="w-4 h-4" /></div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{item.title}</p>
                  <p className="text-xs text-ink-soft mt-1">{formatDate(item.date)}</p>
                </div>
                <div className="hidden sm:block text-xs text-ink-soft text-right truncate">{item.detail}</div>
                <div className="text-right">
                  <p className={`font-mono-num font-semibold text-sm ${outgoing ? "text-ink" : "text-green-700"}`}>
                    {outgoing ? "−" : "+"} {brl(item.amount)}
                  </p>
                  <span className={badgeClass(item.status)}>{item.statusLabel}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </DashboardShell>
  );
}
