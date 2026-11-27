import type { DocumentData, QueryDocumentSnapshot } from "firebase-admin/firestore";

import { adminDb } from "@/lib/firebase-admin";
import {
  DOCUMENT_LABEL,
  IDENTITY_DOCUMENT_TYPES,
  isDocumentType,
  type DocumentType,
  type MemberDocument,
} from "@/lib/documents-types";

export const documentDocId = (memberId: string, type: DocumentType) => `${memberId}_${type}`;

function toIso(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  const maybe = value as { toDate?: () => Date };
  return typeof maybe.toDate === "function" ? maybe.toDate().toISOString() : "";
}

function fromDoc(doc: QueryDocumentSnapshot<DocumentData>, includeImage: boolean): MemberDocument | null {
  const data = doc.data();
  if (!isDocumentType(data.type)) return null;
  return {
    type: data.type,
    label: DOCUMENT_LABEL[data.type],
    uploadedAt: toIso(data.uploadedAt),
    sizeKb: Math.round(Number(data.sizeBytes || 0) / 1024),
    ...(includeImage ? { dataUrl: String(data.dataUrl || "") } : null),
  };
}

/** Documentos do associado. Sem `includeImage` não carrega o conteúdo das imagens. */
export async function listMemberDocuments(memberId: string, includeImage = false) {
  const base = adminDb.collection("memberDocuments").where("memberId", "==", memberId);
  const snap = await (includeImage ? base : base.select("type", "uploadedAt", "sizeBytes")).get();
  return snap.docs
    .map((doc) => fromDoc(doc, includeImage))
    .filter((item): item is MemberDocument => item !== null)
    .sort((a, b) => a.type.localeCompare(b.type));
}

/** Só os tipos enviados (consulta leve, sem imagens). */
export async function listDocumentTypes(memberId: string): Promise<DocumentType[]> {
  const snap = await adminDb
    .collection("memberDocuments")
    .where("memberId", "==", memberId)
    .select("type")
    .get();
  return snap.docs.map((doc) => doc.data().type).filter(isDocumentType);
}

export const hasIdentityDocument = (types: string[]) =>
  IDENTITY_DOCUMENT_TYPES.some((type) => types.includes(type));
