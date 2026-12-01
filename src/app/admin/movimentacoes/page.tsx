"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Clock3,
  FileSpreadsheet,
  Gift,
  LoaderCircle,
  ReceiptText,
  Search,
  X,
} from "lucide-react";

import AdminShell from "@/components/AdminShell";
import { csvDate, downloadCsv } from "@/lib/csv";
import { brl } from "@/lib/dashboard-meta";
import { fetchMovements } from "@/lib/movements-client";
import {
  MOVEMENT_KIND_LABEL,
  type Movement,
  type MovementKind,
  type MovementsResponse,
} from "@/lib/movements-types";

type KindFilter = "todos" | MovementKind;
type StatusFilter = "todos" | Movement["status"];

const KIND_OPTIONS: { id: KindFilter; label: string }[] = [
  { id: "todos", label: "Tudo" },
  { id: "ativacao", label: "Ativações" },
  { id: "deposito", label: "Depósitos" },
  { id: "recorrencia", label: "Recorrências" },
  { id: "saque", label: "Saques" },
  { id: "bonus", label: "Bônus" },
  { id: "credito", label: "Crédito" },
];

const STATUS_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "confirmado", label: "Concluídos" },
  { id: "pendente", label: "Pendentes" },
  { id: "recusado", label: "Recusados" },
];

const BADGE: Record<Movement["status"], string> = {
  confirmado: "bg-green-100 text-green-700",
  pendente: "bg-amber-100 text-amber-600",
  recusado: "bg-brick-100 text-brick-600",
};

const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR");
};

function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-xl bg-[#eef1ec] p-1">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onChange(option.id)}
          className={`whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-semibold transition ${value === option.id ? "bg-white text-green-800 shadow-sm" : "text-ink-soft hover:text-ink"}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function MovementsContent() {
  const memberFilter = useSearchParams().get("membro")?.trim() || "";
  const [data, setData] = useState<MovementsResponse | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<KindFilter>("todos");
  const [status, setStatus] = useState<StatusFilter>("todos");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    /* eslint-disable react-hooks/set-state-in-effect -- reset the list when the member filter changes */
    setData(null);
    setError("");
    /* eslint-enable react-hooks/set-state-in-effect */
    fetchMovements(memberFilter ? { memberId: memberFilter } : { all: true, limit: 400 })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Não foi possível carregar as movimentações.");
      });
    return () => {
      active = false;
    };
  }, [memberFilter]);

  const applyFilters = useCallback(
    (list: Movement[]) => {
      const term = search.trim().toLowerCase();
      return list.filter((item) => {
        if (kind !== "todos" && item.kind !== kind) return false;
        if (status !== "todos" && item.status !== status) return false;
        if (!term) return true;
        return (
          item.memberName.toLowerCase().includes(term) ||
          item.memberEmail.toLowerCase().includes(term) ||
          item.detail.toLowerCase().includes(term)
        );
      });
    },
    [kind, search, status],
  );
  const items = useMemo(() => applyFilters(data?.items ?? []), [applyFilters, data]);

  async function exportSheet() {
    setExporting(true);
    try {
      // Busca o máximo disponível (a tela mostra só as mais recentes) e aplica os mesmos filtros.
      const full = memberFilter ? data : await fetchMovements({ all: true, limit: 1000 });
      const rows = applyFilters(full?.items ?? []).map((item) => [
        csvDate(item.date),
        item.memberName,
        item.memberEmail,
        MOVEMENT_KIND_LABEL[item.kind],
        item.direction === "saida" ? "Saída" : "Entrada",
        item.amount,
        item.statusLabel,
        item.detail,
      ]);
      downloadCsv(
        `movimentacoes-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Data", "Associado", "E-mail", "Tipo", "Sentido", "Valor (R$)", "Status", "Detalhe"],
        rows,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível exportar.");
    } finally {
      setExporting(false);
    }
  }

  const summary = data?.summary;
  const memberName = memberFilter ? data?.items[0]?.memberName : "";

  const cards = [
    { label: "Depósitos confirmados", value: brl(summary?.entradas ?? 0), icon: ArrowDownToLine },
    { label: "Saques pagos", value: brl(summary?.saques ?? 0), icon: ArrowUpFromLine },
    { label: "Saques em análise", value: brl(summary?.emAnalise ?? 0), icon: Clock3 },
    { label: "Bônus creditados", value: brl(summary?.bonus ?? 0), icon: Gift },
  ];

  return (
    <AdminShell
      title="Movimentações"
      subtitle={memberFilter ? "Extrato completo do associado" : "Depósitos, saques e bônus de todos os associados"}
    >
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="admin-metric">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{card.label}</p>
                <p className="mt-2 font-display text-xl font-semibold tracking-tight text-ink">{card.value}</p>
              </div>
              <span className="admin-metric-icon"><card.icon className="h-4 w-4" /></span>
            </div>
          </div>
        ))}
      </section>

      <div className="card mb-4 p-3.5">
        <div className="flex flex-col gap-3">
          {memberFilter ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-green-50 px-3.5 py-2.5 text-sm">
              <span className="text-ink-soft">
                Associado: <strong className="text-ink">{memberName || memberFilter}</strong>
                {data?.availableToWithdraw != null ? (
                  <> · livre para saque <strong className="text-green-700">{brl(data.availableToWithdraw)}</strong></>
                ) : null}
              </span>
              <Link href="/admin/movimentacoes" className="inline-flex items-center gap-1 text-xs font-semibold text-green-800 hover:underline">
                <X className="h-3.5 w-3.5" /> Ver todos
              </Link>
            </div>
          ) : null}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <label className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
              <input
                className="field !pl-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar associado, e-mail ou detalhe"
              />
            </label>
            <Chips options={KIND_OPTIONS} value={kind} onChange={setKind} />
            <Chips options={STATUS_OPTIONS} value={status} onChange={setStatus} />
            <button type="button" disabled={!data || exporting} onClick={() => void exportSheet()} className="btn-outline btn-md whitespace-nowrap">
              {exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
              Exportar planilha
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-brick-100 bg-brick-100/50 p-4 text-sm text-brick-600">{error}</div>
      ) : !data ? (
        <div className="card flex min-h-60 items-center justify-center">
          <LoaderCircle className="h-5 w-5 animate-spin text-green-700" />
          <span className="ml-2 text-sm text-ink-soft">Carregando movimentações...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="card flex min-h-64 flex-col items-center justify-center p-8 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-green-100"><ReceiptText className="h-5 w-5 text-green-700" /></span>
          <h2 className="font-display font-semibold">Nenhuma movimentação encontrada</h2>
          <p className="mt-1 max-w-sm text-sm text-ink-soft">Ajuste os filtros ou aguarde novas operações dos associados.</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="admin-table-head">
                <tr>{["Data", "Associado", "Tipo", "Detalhe", "Valor", "Status"].map((label) => <th key={label}>{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {items.map((item) => (
                  <tr key={item.id} className="admin-table-row">
                    <td className="whitespace-nowrap text-xs text-ink-soft">{formatDate(item.date)}</td>
                    <td>
                      <Link href={`/admin/movimentacoes?membro=${item.memberId}`} className="font-semibold text-ink hover:text-green-700">
                        {item.memberName}
                      </Link>
                      {item.memberEmail ? <p className="text-[11px] text-ink-soft">{item.memberEmail}</p> : null}
                    </td>
                    <td className="text-sm">{MOVEMENT_KIND_LABEL[item.kind]}</td>
                    <td className="max-w-[260px] truncate text-xs text-ink-soft" title={item.detail}>{item.detail || "—"}</td>
                    <td className={`whitespace-nowrap font-mono-num text-sm font-semibold ${item.direction === "saida" ? "text-ink" : "text-green-700"}`}>
                      {item.direction === "saida" ? "−" : "+"} {brl(item.amount)}
                    </td>
                    <td>
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${BADGE[item.status]}`}>
                        {item.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line-soft px-4 py-3 text-[11px] text-ink-faint">
            {items.length} movimentações{memberFilter ? "" : " · exibindo as mais recentes de cada tipo"}
          </p>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminMovimentacoesPage() {
  return (
    <Suspense fallback={null}>
      <MovementsContent />
    </Suspense>
  );
}
