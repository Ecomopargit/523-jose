/** Documentos do associado (sem dependências de servidor, usável no navegador). */

export type DocumentType = "cnh" | "rg" | "comprovante";

export const DOCUMENT_TYPES: { id: DocumentType; label: string; hint: string }[] = [
  { id: "cnh", label: "CNH", hint: "Foto aberta, frente e verso se possível" },
  { id: "rg", label: "RG (identidade)", hint: "Foto legível, sem cortes" },
  { id: "comprovante", label: "Comprovante de residência", hint: "Conta de luz, água ou internet recente" },
];

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  cnh: "CNH",
  rg: "RG (identidade)",
  comprovante: "Comprovante de residência",
};

/** Basta um destes para valer como documento de identificação. */
export const IDENTITY_DOCUMENT_TYPES: DocumentType[] = ["cnh", "rg"];

export function isDocumentType(value: unknown): value is DocumentType {
  return value === "cnh" || value === "rg" || value === "comprovante";
}

/** Limite do data URL: o Firestore aceita ~1 MiB por documento. */
export const DOCUMENT_MAX_DATA_URL_CHARS = 900_000;

export type MemberDocument = {
  type: DocumentType;
  label: string;
  /** ISO */
  uploadedAt: string;
  sizeKb: number;
  /** Só vem quando a consulta pede as imagens (`include=image`). */
  dataUrl?: string;
};

export type DocumentsResponse = { items: MemberDocument[] };
