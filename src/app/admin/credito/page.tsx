"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { decideCredit, fetchCredits } from "@/lib/credit-client";
import {
  CREDIT_GRACE_DAYS,
  CREDIT_STATUS_LABEL,
  type CreditAction,
  type CreditEligibility,
  type CreditMemberSnapshot,
  type CreditRequest,
  type CreditStatus,
} from "@/lib/credit-types";
import LocationMap from "@/components/LocationMap";
import RiskPanel from "@/components/RiskPanel";
import type { RiskAssessment } from "@/lib/risk-types";
import { brl } from "@/lib/dashboard-meta";
import { fetchDocuments } from "@/lib/documents-client";
import { DOCUMENT_TYPES, type MemberDocument } from "@/lib/documents-types";
import { fetchMovements } from "@/lib/movements-client";
import { MOVEMENT_KIND_LABEL, type MovementsResponse } from "@/lib/movements-types";
import {
  Check,
  CheckCircle2,
  Clock3,
  FileImage,
  HandCoins,
  LoaderCircle,
  ReceiptText,
  Search,
  Send,
  X,
  XCircle,
} from "lucide-react";

type Filter = "todos" | CreditStatus;

const STATUS_STYLE: Record<CreditStatus, string> = {
  solicitado: "bg-amber-100 text-amber-600",
  aprovado: "bg-[#e8eef8] text-[#345a91]",
  liberado: "bg-green-100 text-green-700",
  recusado: "bg-brick-100 text-brick-600",
};

const dateTime = (iso: string) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";
const dateOnly = (iso: string) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");

function StatusBadge({ status }: { status: CreditStatus }) {
  const Icon = status === "liberado" ? CheckCircle2 : status === "recusado" ? XCircle : Clock3;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLE[status]}`}>
      <Icon className="h-3 w-3" />
      {CREDIT_STATUS_LABEL[status]}
    </span>
  );
}

export default function CreditoAdminPage() {
  const [items, setItems] = useState<CreditRequest[]>([]);
  const [filter, setFilter] = useState<Filter>("solicitado");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await fetchCredits({ all: true });
      setItems(result.items);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os pedidos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial vinda da API
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (item) =>
        (filter === "todos" || item.status === filter) &&
        (!term ||
          item.memberName.toLowerCase().includes(term) ||
          item.memberCpf.includes(term) ||
          item.memberEmail.toLowerCase().includes(term)),
    );
  }, [filter, items, search]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const count = (status: CreditStatus) => items.filter((item) => item.status === status);
  const sum = (list: CreditRequest[]) => list.reduce((total, item) => total + item.value, 0);

  const cards = [
    { label: "Em análise", value: String(count("solicitado").length), note: brl(sum(count("solicitado"))), icon: Clock3 },
    { label: "Aprovados (a pagar)", value: String(count("aprovado").length), note: brl(sum(count("aprovado"))), icon: Check },
    { label: "Liberados", value: brl(sum(count("liberado"))), note: `${count("liberado").length} pedidos`, icon: CheckCircle2 },
    { label: "Recusados", value: String(count("recusado").length), note: brl(sum(count("recusado"))), icon: XCircle },
  ];

  return (
    <AdminShell title="Crédito" subtitle="Análise e decisão dos pedidos de crédito">
      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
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

      <div className="card mb-4 p-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <label className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input className="field !pl-10" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar associado, CPF ou e-mail" />
          </label>
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-[#eef1ec] p-1">
            {(["solicitado", "aprovado", "liberado", "recusado", "todos"] as const).map((value) => (
              <button key={value} type="button" onClick={() => setFilter(value)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-semibold transition ${filter === value ? "bg-white text-green-800 shadow-sm" : "text-ink-soft hover:text-ink"}`}>
                {value === "todos" ? "Todos" : CREDIT_STATUS_LABEL[value]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-2xl border border-brick-100 bg-brick-100/50 p-4 text-sm text-brick-600">{error}</div>
      ) : loading ? (
        <div className="card flex min-h-60 items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin text-green-700" /><span className="ml-2 text-sm text-ink-soft">Carregando pedidos...</span></div>
      ) : filtered.length === 0 ? (
        <div className="card flex min-h-64 flex-col items-center justify-center p-8 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-green-100"><HandCoins className="h-5 w-5 text-green-700" /></span>
          <h2 className="font-display font-semibold">Nenhum pedido encontrado</h2>
          <p className="mt-1 max-w-sm text-sm text-ink-soft">Os pedidos de crédito dos associados aparecerão aqui para análise.</p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="admin-table-head"><tr>{["Associado", "Valor", "Solicitado em", "Status", ""].map((label) => <th key={label || "action"}>{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-line-soft">
                {filtered.map((item) => (
                  <tr key={item.id} className="admin-table-row" onClick={() => setSelectedId(item.id)}>
                    <td>
                      <p className="font-semibold text-ink">{item.memberName}</p>
                      <p className="mt-0.5 text-xs text-ink-faint">{item.memberCpf || item.memberEmail || "—"}</p>
                    </td>
                    <td className="font-mono-num text-base font-semibold text-green-800">{brl(item.value)}</td>
                    <td className="text-sm text-ink-soft">{dateTime(item.requestedAt)}</td>
                    <td><StatusBadge status={item.status} /></td>
                    <td><button type="button" className="rounded-lg px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-50" onClick={(event) => { event.stopPropagation(); setSelectedId(item.id); }}>Analisar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selected ? (
        <CreditDrawer
          key={selected.id}
          item={selected}
          onClose={() => setSelectedId(null)}
          onChanged={(next) => setItems((current) => current.map((entry) => (entry.id === next.id ? next : entry)))}
        />
      ) : null}
    </AdminShell>
  );
}

type Detail = {
  member?: CreditMemberSnapshot;
  eligibility?: CreditEligibility;
  credits: CreditRequest[];
  risk?: RiskAssessment;
  movements: MovementsResponse | null;
};

function CreditDrawer({
  item,
  onClose,
  onChanged,
}: {
  item: CreditRequest;
  onClose: () => void;
  onChanged: (item: CreditRequest) => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailError, setDetailError] = useState("");
  const [note, setNote] = useState(item.adminNote);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  // Documentos só são baixados quando o admin pede (as imagens são pesadas).
  const [docs, setDocs] = useState<MemberDocument[] | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState("");
  const [viewing, setViewing] = useState<MemberDocument | null>(null);

  async function loadDocuments() {
    setDocsLoading(true);
    setDocsError("");
    try {
      setDocs(await fetchDocuments({ memberId: item.memberId, images: true }));
    } catch (err) {
      setDocsError(err instanceof Error ? err.message : "Não foi possível carregar os documentos.");
    } finally {
      setDocsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetchCredits({ memberId: item.memberId }), fetchMovements({ memberId: item.memberId })])
      .then(([credits, movements]) => {
        if (!active) return;
        setDetail({ member: credits.member, eligibility: credits.eligibility, credits: credits.items, risk: credits.risk, movements });
      })
      .catch((err) => {
        if (active) setDetailError(err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
      });
    return () => {
      active = false;
    };
  }, [item.memberId]);

  async function act(action: CreditAction) {
    if (action === "recusar" && !note.trim()) {
      setFeedback("Escreva o motivo da recusa: o associado vai ver essa mensagem.");
      return;
    }
    setBusy(true);
    setFeedback("");
    const result = await decideCredit(item.id, action, note);
    setBusy(false);
    if (!result.ok) return setFeedback(result.error);
    onChanged(result.item);
    if (action !== "aprovar") onClose();
  }

  const member = detail?.member;
  const previous = (detail?.credits ?? []).filter((entry) => entry.id !== item.id);
  const movements = detail?.movements;
  const days = detail?.eligibility?.daysSinceActivation ?? null;
  const inGrace = days === null || days < CREDIT_GRACE_DAYS;
  const canApprove = item.status === "solicitado";
  const canRelease = item.status === "aprovado";
  const canRefuse = item.status === "solicitado" || item.status === "aprovado";

  return (
    <div className="fixed inset-0 z-[70] flex justify-end">
      <button type="button" className="absolute inset-0 bg-green-950/45 backdrop-blur-[2px]" aria-label="Fechar painel" onClick={onClose} />
      <aside className="relative h-full w-full max-w-xl overflow-y-auto border-l border-white/20 bg-surface shadow-2xl animate-fade-up">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line-soft bg-white/95 px-5 py-4 backdrop-blur">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">Pedido de crédito</p><p className="mt-1 font-display font-semibold">{item.memberName}</p></div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-ink-soft hover:bg-green-50" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </header>

        <div className="space-y-5 p-5">
          <div className="rounded-[20px] bg-green-950 p-5 text-white">
            <p className="text-xs text-white/55">Valor solicitado</p>
            <p className="mt-2 font-display font-mono-num text-3xl font-semibold">{brl(item.value)}</p>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
              <StatusBadge status={item.status} />
              <span className="text-[11px] text-white/55">{dateTime(item.requestedAt)}</span>
            </div>
          </div>

          <section className="grid grid-cols-2 gap-3">
            <Data label="Chave PIX" value={item.pixKey || "—"} />
            <Data label="Motivo informado" value={item.reason || "Não informado"} />
          </section>

          {item.decidedAt ? (
            <p className="rounded-2xl border border-line-soft p-4 text-xs text-ink-soft">
              Última decisão em {dateTime(item.decidedAt)}{item.decidedByName ? ` por ${item.decidedByName}` : ""}
              {item.adminNote ? <span className="mt-1 block text-ink">“{item.adminNote}”</span> : null}
            </p>
          ) : null}

          <section>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-green-600">Perfil do associado</p>
            {detailError ? (
              <p className="rounded-xl bg-brick-100 px-3 py-2 text-xs text-brick-600">{detailError}</p>
            ) : !detail ? (
              <p className="flex items-center gap-2 text-xs text-ink-soft"><LoaderCircle className="h-4 w-4 animate-spin text-green-700" />Carregando histórico...</p>
            ) : (
              <div className="space-y-3">
                {inGrace ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-ink-soft">
                    Atenção: dentro da carência de {CREDIT_GRACE_DAYS} dias ({days === null ? "sem ativação" : `${days} dias desde a ativação`}).
                  </p>
                ) : null}
                <div className="grid grid-cols-2 gap-3">
                  <Data label="Status" value={member?.status ? member.status.charAt(0).toUpperCase() + member.status.slice(1) : "—"} />
                  <Data label="Dias desde a ativação" value={days === null ? "Nunca ativou" : `${days} dias`} />
                  <Data label="Cadastro em" value={dateOnly(member?.createdAt ?? "")} />
                  <Data label="Ativação vence em" value={dateTime(member?.activeUntil ?? "")} />
                  <Data label="Saldo disponível" value={brl((member?.saldoDisponivel ?? 0) + (member?.saldoBonus ?? 0))} />
                  <Data label="Depósitos feitos" value={String(member?.depositosCount ?? 0)} />
                  <Data label="CPF" value={member?.cpf || item.memberCpf || "—"} />
                  <Data label="Contato" value={[member?.telefone, member?.email].filter(Boolean).join(" · ") || "—"} />
                </div>
                {member?.notasAdmin ? <Data label="Notas do admin sobre o associado" value={member.notasAdmin} /> : null}
              </div>
            )}
          </section>

          {detail?.risk ? (
            <section>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-green-600">Verificação do cadastro</p>
              <RiskPanel risk={detail.risk} />
            </section>
          ) : null}

          <section>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-green-600">Localização do associado</p>
            {(() => {
              const location = item.location ?? member?.location ?? null;
              if (!location) {
                return (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-ink-soft">
                    Este associado não informou a localização.
                  </p>
                );
              }
              return (
                <div className="space-y-2">
                  <LocationMap location={location} height={220} />
                  <p className="text-[11.5px] text-ink-soft">
                    {item.location ? "Capturada no momento do pedido" : "Salva no cadastro"}
                    {location.capturedAt ? ` · ${dateTime(location.capturedAt)}` : ""}
                    {member?.cidade ? ` · Endereço cadastrado: ${member.cidade}/${member.estado}` : ""}
                  </p>
                </div>
              );
            })()}
          </section>

          <section>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-green-600">Documentos do associado</p>
            {docs === null ? (
              <button type="button" disabled={docsLoading} onClick={() => void loadDocuments()} className="btn-outline btn-md w-full">
                {docsLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileImage className="h-4 w-4" />}
                {docsLoading ? "Carregando documentos..." : "Ver documentos enviados"}
              </button>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {DOCUMENT_TYPES.map((type) => {
                  const doc = docs.find((entry) => entry.type === type.id);
                  return doc?.dataUrl ? (
                    <button key={type.id} type="button" onClick={() => setViewing(doc)} className="group overflow-hidden rounded-2xl border border-line-soft bg-white text-left hover:border-green-500">
                      {/* eslint-disable-next-line @next/next/no-img-element -- documento do associado (data URL) */}
                      <img src={doc.dataUrl} alt={doc.label} className="h-28 w-full object-cover" />
                      <span className="block px-2.5 py-2">
                        <span className="block text-[11px] font-semibold text-ink">{type.label}</span>
                        <span className="block text-[10px] text-ink-faint">{dateOnly(doc.uploadedAt)} · ampliar</span>
                      </span>
                    </button>
                  ) : (
                    <div key={type.id} className="flex h-full min-h-[8.5rem] flex-col items-center justify-center rounded-2xl border border-dashed border-line px-2 text-center">
                      <FileImage className="h-5 w-5 text-ink-faint" />
                      <span className="mt-1.5 text-[11px] font-semibold text-ink-soft">{type.label}</span>
                      <span className="text-[10px] text-ink-faint">Não enviado</span>
                    </div>
                  );
                })}
              </div>
            )}
            {docsError ? <p className="mt-2 rounded-xl bg-brick-100 px-3 py-2 text-xs text-brick-600">{docsError}</p> : null}
          </section>

          {detail ? (
            <>
              <section>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-green-600">Créditos anteriores</p>
                {previous.length === 0 ? (
                  <p className="text-xs text-ink-soft">Primeiro pedido de crédito deste associado.</p>
                ) : (
                  <ul className="divide-y divide-line-soft rounded-2xl border border-line-soft">
                    {previous.map((entry) => (
                      <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <div>
                          <p className="font-mono-num font-semibold">{brl(entry.value)}</p>
                          <p className="text-[11px] text-ink-faint">{dateTime(entry.requestedAt)}{entry.status === "recusado" && entry.adminNote ? ` · ${entry.adminNote}` : ""}</p>
                        </div>
                        <StatusBadge status={entry.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-green-600">Histórico de movimentações</p>
                  <Link href={`/admin/movimentacoes?membro=${item.memberId}`} className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 hover:underline">
                    <ReceiptText className="h-3 w-3" />Abrir completo
                  </Link>
                </div>
                {movements ? (
                  <>
                    <div className="mb-3 grid grid-cols-3 gap-2">
                      <Mini label="Depositado" value={brl(movements.summary.entradas)} />
                      <Mini label="Sacado" value={brl(movements.summary.saques)} />
                      <Mini label="Bônus" value={brl(movements.summary.bonus)} />
                    </div>
                    {movements.items.length === 0 ? (
                      <p className="text-xs text-ink-soft">Sem movimentações registradas.</p>
                    ) : (
                      <ul className="max-h-72 divide-y divide-line-soft overflow-y-auto rounded-2xl border border-line-soft">
                        {movements.items.map((entry) => (
                          <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                            <div className="min-w-0">
                              <p className="truncate font-medium">{MOVEMENT_KIND_LABEL[entry.kind]} · {entry.statusLabel}</p>
                              <p className="text-[11px] text-ink-faint">{dateTime(entry.date)}</p>
                            </div>
                            <p className={`font-mono-num font-semibold ${entry.status === "recusado" ? "text-ink-faint line-through" : entry.direction === "saida" ? "text-brick-600" : "text-green-800"}`}>
                              {entry.direction === "saida" ? "−" : "+"}{brl(entry.amount)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : null}
              </section>
            </>
          ) : null}

          {canApprove || canRelease || canRefuse ? (
            <section className="space-y-3 border-t border-line-soft pt-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Mensagem / nota {canRefuse ? "(obrigatória ao recusar)" : ""}</label>
                <textarea className="field min-h-20" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: comprovante enviado, motivo da recusa..." />
              </div>
              {feedback ? <p className="rounded-xl bg-brick-100 px-3 py-2 text-xs text-brick-600">{feedback}</p> : null}
              <div className="space-y-2">
                {canApprove ? <button disabled={busy} type="button" onClick={() => void act("aprovar")} className="btn-primary btn-md w-full"><Check className="h-4 w-4" />Aprovar pedido de {brl(item.value)}</button> : null}
                {canRelease ? <button disabled={busy} type="button" onClick={() => void act("liberar")} className="btn-primary btn-md w-full"><Send className="h-4 w-4" />Confirmar PIX enviado de {brl(item.value)}</button> : null}
                {canRefuse ? <button disabled={busy} type="button" onClick={() => void act("recusar")} className="btn-outline btn-md w-full !text-brick-600"><XCircle className="h-4 w-4" />Recusar pedido</button> : null}
              </div>
              {canApprove ? <p className="text-[11px] text-ink-faint">Aprovar não altera o saldo do associado. Após enviar o PIX, marque como liberado.</p> : null}
            </section>
          ) : null}
        </div>
      </aside>

      {viewing?.dataUrl ? (
        <div className="fixed inset-0 z-[90] flex flex-col bg-black/90" role="dialog" aria-label={`Documento: ${viewing.label}`}>
          <div className="flex items-center justify-between px-5 py-4 text-white">
            <p className="text-sm font-semibold">{viewing.label} · {item.memberName}</p>
            <button type="button" onClick={() => setViewing(null)} className="rounded-xl p-2 hover:bg-white/10" aria-label="Fechar documento"><X className="h-5 w-5" /></button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4" onClick={() => setViewing(null)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- documento do associado (data URL) */}
            <img src={viewing.dataUrl} alt={viewing.label} className="max-h-full max-w-full object-contain" onClick={(event) => event.stopPropagation()} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Data({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line-soft p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="mt-1 break-words text-sm font-medium">{value}</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#eef1ec] px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="mt-0.5 font-mono-num text-sm font-semibold text-green-800">{value}</p>
    </div>
  );
}
