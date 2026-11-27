"use client";

import { useRef } from "react";
import { CheckCircle2, FileImage, LoaderCircle, Trash2, Upload } from "lucide-react";

import { DOCUMENT_TYPES, type DocumentType } from "@/lib/documents-types";

export type DocumentSlotState = {
  /** Pré-visualização local (foto escolhida agora). */
  previewUrl?: string;
  /** Já está salvo no servidor. */
  uploaded?: boolean;
  /** ISO do envio, quando já salvo. */
  uploadedAt?: string;
};

type Props = {
  slots: Partial<Record<DocumentType, DocumentSlotState>>;
  busyType?: DocumentType | null;
  disabled?: boolean;
  onPick: (type: DocumentType, file: File) => void;
  onRemove?: (type: DocumentType) => void;
};

/** Campos de anexo (CNH, RG, comprovante). Só apresenta: quem usa decide o que fazer com o arquivo. */
export default function DocumentSlots({ slots, busyType = null, disabled = false, onPick, onRemove }: Props) {
  const inputs = useRef<Partial<Record<DocumentType, HTMLInputElement | null>>>({});

  return (
    <div className="space-y-3">
      {DOCUMENT_TYPES.map((doc) => {
        const slot = slots[doc.id];
        const filled = Boolean(slot?.previewUrl || slot?.uploaded);
        const busy = busyType === doc.id;
        return (
          <div key={doc.id} className="flex items-center gap-3 rounded-[14px] border border-line-soft bg-surface p-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-green-50">
              {slot?.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- pré-visualização local (data URL)
                <img src={slot.previewUrl} alt={`Prévia: ${doc.label}`} className="h-full w-full object-cover" />
              ) : filled ? (
                <CheckCircle2 className="h-6 w-6 text-green-700" />
              ) : (
                <FileImage className="h-6 w-6 text-ink-faint" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{doc.label}</p>
              <p className="text-[11.5px] text-ink-soft">
                {slot?.uploaded
                  ? `Enviado${slot.uploadedAt ? ` em ${new Date(slot.uploadedAt).toLocaleDateString("pt-BR")}` : ""}`
                  : slot?.previewUrl
                    ? "Pronto para enviar"
                    : doc.hint}
              </p>
            </div>
            <input
              ref={(element) => {
                inputs.current[doc.id] = element;
              }}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) onPick(doc.id, file);
              }}
            />
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={disabled || busy}
                onClick={() => inputs.current[doc.id]?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
              >
                {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {filled ? "Trocar" : "Anexar"}
              </button>
              {filled && onRemove ? (
                <button
                  type="button"
                  disabled={disabled || busy}
                  onClick={() => onRemove(doc.id)}
                  aria-label={`Remover ${doc.label}`}
                  className="rounded-lg p-2 text-brick-600 hover:bg-brick-100 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
