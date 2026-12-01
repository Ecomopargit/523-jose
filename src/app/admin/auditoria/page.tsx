"use client";

import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, History, LoaderCircle, Search } from "lucide-react";

import AdminShell from "@/components/AdminShell";
import { adminGet } from "@/lib/admin-client";
import { AUDIT_ACTION_LABEL, type AuditEntry } from "@/lib/audit-types";
import { csvDate, downloadCsv } from "@/lib/csv";
import { brl } from "@/lib/dashboard-meta";

type TypeFilter = "todos" | AuditEntry["type"];

const when = (iso: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

const ACTION_STYLE: Record<AuditEntry["action"], string> = {
  aprovar: "bg-[#e8eef8] text-[#345a91]",
  liberar: "bg-green-100 text-green-700",
  pago: "bg-green-100 text-green-700",
  processando: "bg-amber-100 text-amber-600",
  recusar: "bg-brick-100 text-brick-600",
  rejeitado: "bg-brick-100 text-brick-600",
};

export default function AuditoriaPage() {
  const [items, setItems] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState<TypeFilter>("todos");

  useEffect(() => {
    let active = true;
    adminGet<{ items: AuditEntry[] }>("/api/admin/approvals", "Não foi possível carregar o histórico.")
      .then((result) => active && setItems(result.items))
      .catch((err: unknown) => active && setError(err instanceof Error ? err.message : "Erro ao carregar."));
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (items ?? []).filter(
      (entry) =>
        (type === "todos" || entry.type === type) &&
        (!term || entry.memberName.toLowerCase().includes(term) || entry.adminName.toLowerCase().includes(term) || entry.note.toLowerCase().includes(term)),
    );
  }, [items, search, type]);

  const byAdmin = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of items ?? []) map.set(entry.adminName, (map.get(entry.adminName) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  function exportSheet() {
    downloadCsv(
      `historico-decisoes-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Data", "Tipo", "Ação", "Associado", "Valor (R$)", "Responsável", "Nota"],
      filtered.map((entry) => [csvDate(entry.at), entry.type === "credito" ? "Crédito" : "Saque", AUDIT_ACTION_LABEL[entry.action], entry.memberName, entry.value, entry.adminName, entry.note]),
    );
  }

  return (
    <AdminShell title="Histórico de decisões" subtitle="Quem aprovou, pagou ou recusou cada pedido">
      {byAdmin.length ? (
        <section className="mb-5 flex flex-wrap gap-2">
          {byAdmin.map(([name, total]) => (
            <span key={name} className="rounded-full bg-[#eef1ec] px-3 py-1.5 text-xs font-semibold text-ink-soft">{name}: {total}</span>
          ))}
        </section>
      ) : null}

      <div className="card mb-4 p-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <label className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input className="field !pl-10" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar associado, responsável ou nota" />
          </label>
          <div className="flex gap-1 rounded-xl bg-[#eef1ec] p-1">
            {(["todos", "credito", "saque"] as const).map((value) => (
              <button key={value} type="button" onClick={() => setType(value)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-semibold transition ${type === value ? "bg-white text-green-800 shadow-sm" : "text-ink-soft hover:text-ink"}`}>
                {value === "todos" ? "Tudo" : value === "credito" ? "Crédito" : "Saques"}
              </button>
            ))}
          </div>
          <button type="button" disabled={!items?.length} onClick={exportSheet} className="btn-outline btn-md whitespace-nowrap"><FileSpreadsheet className="h-4 w-4" />Exportar planilha</button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-brick-100 bg-brick-100/50 p-4 text-sm text-brick-600">{error}</div>
      ) : !items ? (
        <div className="card flex min-h-60 items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-green-700" /><span className="ml-2 text-sm text-ink-soft">Carregando histórico...</span></div>
      ) : filtered.length === 0 ? (
        <div className="card flex min-h-64 flex-col items-center justify-center p-8 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-green-100"><History className="h-5 w-5 text-green-700" /></span>
          <h2 className="font-display font-semibold">Nenhuma decisão registrada</h2>
          <p className="mt-1 max-w-sm text-sm text-ink-soft">As aprovações, pagamentos e recusas aparecerão aqui.</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="admin-table-head"><tr>{["Data", "Tipo", "Ação", "Associado", "Valor", "Responsável", "Nota"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-line-soft">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="admin-table-row">
                    <td className="whitespace-nowrap text-xs text-ink-soft">{when(entry.at)}</td>
                    <td className="text-sm">{entry.type === "credito" ? "Crédito" : "Saque"}</td>
                    <td><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${ACTION_STYLE[entry.action]}`}>{AUDIT_ACTION_LABEL[entry.action]}</span></td>
                    <td className="text-sm font-semibold">{entry.memberName || "—"}</td>
                    <td className="font-mono-num text-sm font-semibold">{brl(entry.value)}</td>
                    <td className="text-sm">{entry.adminName}</td>
                    <td className="max-w-[240px] truncate text-xs text-ink-soft" title={entry.note}>{entry.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line-soft px-4 py-3 text-[11px] text-ink-faint">{filtered.length} registros</p>
        </div>
      )}
    </AdminShell>
  );
}
