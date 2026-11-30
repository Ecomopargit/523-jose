"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardShell from "@/components/DashboardShell";
import { useMemberSession } from "@/hooks/useMemberSession";
import DocumentSlots, { type DocumentSlotState } from "@/components/DocumentSlots";
import LocationPicker from "@/components/LocationPicker";
import { saveMemberLocation } from "@/lib/member-store";
import type { MemberLocation } from "@/lib/location-types";
import { fetchCredits, requestCredit } from "@/lib/credit-client";
import { fileToDocumentDataUrl } from "@/lib/document-image";
import { fetchDocuments, removeDocument, uploadDocument } from "@/lib/documents-client";
import type { DocumentType } from "@/lib/documents-types";
import {
  CREDIT_MAX,
  CREDIT_MIN,
  CREDIT_STATUS_LABEL,
  type CreditEligibility,
  type CreditRequest,
  type CreditStatus,
} from "@/lib/credit-types";
import { brl } from "@/lib/dashboard-meta";
import { CheckCircle2, Clock3, Info, LoaderCircle, Lock, XCircle } from "lucide-react";

const STATUS_STYLE: Record<CreditStatus, string> = {
  solicitado: "bg-amber-100 text-amber-600",
  aprovado: "bg-[#e8eef8] text-[#345a91]",
  liberado: "bg-green-100 text-green-700",
  recusado: "bg-brick-100 text-brick-600",
};

function StatusBadge({ status }: { status: CreditStatus }) {
  const Icon = status === "liberado" ? CheckCircle2 : status === "recusado" ? XCircle : Clock3;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLE[status]}`}>
      <Icon className="h-3 w-3" />
      {CREDIT_STATUS_LABEL[status]}
    </span>
  );
}

export default function CreditoPage() {
  const { member } = useMemberSession();
  const [items, setItems] = useState<CreditRequest[]>([]);
  const [eligibility, setEligibility] = useState<CreditEligibility | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [valor, setValor] = useState("");
  const [chavePix, setChavePix] = useState("");
  const [motivo, setMotivo] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const [docSlots, setDocSlots] = useState<Partial<Record<DocumentType, DocumentSlotState>>>({});
  const [docBusy, setDocBusy] = useState<DocumentType | null>(null);
  const [docError, setDocError] = useState("");

  const [savedLocation, setSavedLocation] = useState<MemberLocation | null>(null);
  const [locError, setLocError] = useState("");

  const load = useCallback(async () => {
    try {
      // Falha ao listar documentos não pode derrubar a tela de crédito.
      const [result, documents] = await Promise.all([
        fetchCredits(),
        fetchDocuments().catch(() => []),
      ]);
      setItems(result.items);
      setEligibility(result.eligibility ?? null);
      setDocSlots(
        Object.fromEntries(
          documents.map((doc) => [doc.type, { uploaded: true, uploadedAt: doc.uploadedAt }]),
        ),
      );
      setLoadError("");
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Não foi possível carregar seus pedidos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!member?.id) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial vinda da API
    void load();
  }, [member?.id, load]);

  useEffect(() => {
    if (member?.chavePix && !chavePix) setChavePix(member.chavePix);
  }, [member?.chavePix, chavePix]);

  const blocked = !eligibility?.eligible;
  const location = savedLocation ?? member?.location ?? null;

  async function handleLocation(next: MemberLocation) {
    setLocError("");
    const result = await saveMemberLocation(next);
    if (!result.ok) {
      setLocError(result.error);
      return;
    }
    setSavedLocation(next);
    await load();
  }

  async function handlePickDocument(type: DocumentType, file: File) {
    setDocError("");
    setDocBusy(type);
    try {
      const dataUrl = await fileToDocumentDataUrl(file);
      const result = await uploadDocument(type, dataUrl);
      if (!result.ok) {
        setDocError(result.error);
        return;
      }
      await load();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : "Não foi possível enviar o documento.");
    } finally {
      setDocBusy(null);
    }
  }

  async function handleRemoveDocument(type: DocumentType) {
    setDocError("");
    setDocBusy(type);
    const result = await removeDocument(type);
    setDocBusy(null);
    if (!result.ok) {
      setDocError(result.error);
      return;
    }
    await load();
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (sending || blocked) return;
    setError("");
    const requested = Number(valor);
    if (requested > CREDIT_MAX) {
      setError(`O valor máximo solicitável é de ${brl(CREDIT_MAX)}.`);
      return;
    }
    setSending(true);
    const result = await requestCredit({ value: requested, pixKey: chavePix, reason: motivo });
    setSending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setValor("");
    setMotivo("");
    setSent(true);
    void load();
  }

  return (
    <DashboardShell showBack backHref="/dashboard">
      <div className="withdraw-hero">
        <div>
          <p className="mb-1.5 text-[12.5px] opacity-70">Crédito subsidiado</p>
          <p className="font-mono-num font-display text-[28px] font-bold">até {brl(CREDIT_MAX)}</p>
        </div>
        <p className="text-right text-xs opacity-60">
          sujeito à análise
          <span className="mt-1 block">carência de {eligibility?.graceDays ?? 30} dias</span>
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_380px]">
        <div className="space-y-6">
          <div className="card p-6 sm:p-8">
            <div className="mb-5 border-b border-line-soft pb-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-600">Sua localização</p>
              <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">Confirme onde você está</h2>
              <p className="mt-1.5 text-sm text-ink-soft">
                Obrigatória para pedir crédito. O administrador vê o ponto no mapa ao analisar seu pedido.
              </p>
            </div>
            <LocationPicker value={location} onChange={(next) => void handleLocation(next)} />
            {locError ? <p role="alert" className="mt-3 rounded-xl bg-brick-100 px-3 py-2.5 text-xs text-brick-600">{locError}</p> : null}
          </div>

          <div className="card p-6 sm:p-8">
            <div className="mb-5 border-b border-line-soft pb-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-600">Seus documentos</p>
              <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">Anexe CNH ou RG</h2>
              <p className="mt-1.5 text-sm text-ink-soft">
                A equipe consulta esses documentos para analisar seu pedido. Eles ficam protegidos e só o
                administrador vê.
              </p>
            </div>
            {loading ? null : (
              <>
                <DocumentSlots
                  slots={docSlots}
                  busyType={docBusy}
                  disabled={docBusy !== null}
                  onPick={(type, file) => void handlePickDocument(type, file)}
                  onRemove={(type) => void handleRemoveDocument(type)}
                />
                {docError ? <p role="alert" className="mt-3 rounded-xl bg-brick-100 px-3 py-2.5 text-xs text-brick-600">{docError}</p> : null}
              </>
            )}
          </div>

          <div className="card p-6 sm:p-8">
            <div className="mb-6 border-b border-line-soft pb-5">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-600">Novo pedido</p>
              <h2 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">Solicitar crédito</h2>
              <p className="mt-1.5 text-sm text-ink-soft">
                A equipe ECOMOPAR analisa seu histórico e aprova ou recusa o pedido.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 text-sm text-ink-soft"><LoaderCircle className="h-4 w-4 animate-spin text-green-700" />Carregando...</div>
            ) : loadError ? (
              <p role="alert" className="rounded-xl bg-brick-100 px-3 py-2.5 text-xs text-brick-600">{loadError}</p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {blocked && eligibility ? (
                  <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-ink-soft">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="space-y-1">
                      {eligibility.reasons.map((reason) => <p key={reason}>{reason}</p>)}
                    </div>
                  </div>
                ) : null}
                {sent ? (
                  <p className="rounded-xl bg-green-100 px-3 py-2.5 text-xs font-semibold text-green-800">
                    Pedido enviado! Você acompanha a análise no histórico abaixo.
                  </p>
                ) : null}

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold">
                    Valor desejado <span className="text-brick-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num text-sm font-semibold text-ink-soft">R$</span>
                    <input
                      type="number"
                      required
                      disabled={blocked}
                      min={CREDIT_MIN}
                      max={CREDIT_MAX}
                      step="0.01"
                      className="field with-prefix"
                      placeholder="0,00"
                      value={valor}
                      onChange={(event) => setValor(event.target.value)}
                    />
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-ink-faint">
                    Mínimo {brl(CREDIT_MIN)} · Máximo {brl(CREDIT_MAX)}
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold">
                    Chave PIX para receber <span className="text-brick-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={blocked}
                    className="field"
                    placeholder="CPF, e-mail, telefone ou chave aleatória"
                    value={chavePix}
                    onChange={(event) => setChavePix(event.target.value)}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold">Para que você precisa do crédito? (opcional)</label>
                  <textarea
                    className="field"
                    disabled={blocked}
                    maxLength={500}
                    placeholder="Ajuda a equipe na análise..."
                    value={motivo}
                    onChange={(event) => setMotivo(event.target.value)}
                  />
                </div>

                {error ? <p role="alert" className="rounded-xl bg-brick-100 px-3 py-2.5 text-xs text-brick-600">{error}</p> : null}
                <button disabled={sending || blocked} type="submit" className="btn-primary w-full py-3.5">
                  {sending ? "Enviando..." : "Enviar pedido de crédito"}
                </button>
              </form>
            )}
          </div>

          <div className="card p-6 sm:p-8">
            <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-600">Meus pedidos</p>
            {items.length === 0 ? (
              <p className="text-sm text-ink-soft">Você ainda não fez nenhum pedido de crédito.</p>
            ) : (
              <ul className="divide-y divide-line-soft">
                {items.map((item) => (
                  <li key={item.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono-num text-base font-semibold text-green-800">{brl(item.value)}</p>
                        <p className="mt-0.5 text-xs text-ink-faint">
                          {item.requestedAt ? new Date(item.requestedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Agora"}
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    {item.status === "recusado" && item.adminNote ? (
                      <p className="mt-2 rounded-xl bg-brick-100/60 px-3 py-2 text-xs text-brick-600">Motivo: {item.adminNote}</p>
                    ) : null}
                    {item.status === "aprovado" ? (
                      <p className="mt-2 text-xs text-ink-soft">Pedido aprovado. O PIX será enviado para a chave informada.</p>
                    ) : null}
                    {item.status === "liberado" ? (
                      <p className="mt-2 text-xs text-ink-soft">PIX enviado para {item.pixKey}.</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-28">
          <div className="card p-6">
            <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-600">Como funciona</p>
            <ul className="space-y-3 text-[12.5px] leading-relaxed text-ink-soft">
              <li className="flex gap-2.5"><Info className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />Você pode pedir até {brl(CREDIT_MAX)} por pedido.</li>
              <li className="flex gap-2.5"><Info className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />É preciso estar ativo e ter passado {eligibility?.graceDays ?? 30} dias da ativação.</li>
              <li className="flex gap-2.5"><Info className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />O administrador analisa seu histórico e aprova ou recusa. Se recusar, você vê o motivo aqui.</li>
              <li className="flex gap-2.5"><Info className="mt-0.5 h-4 w-4 shrink-0 text-green-700" />Só um pedido por vez pode ficar em andamento.</li>
            </ul>
          </div>
        </aside>
      </div>
    </DashboardShell>
  );
}
