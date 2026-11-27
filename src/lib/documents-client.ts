import { auth } from "@/lib/firebase";
import type { DocumentsResponse, DocumentType } from "@/lib/documents-types";

async function authHeaders() {
  const user = auth.currentUser;
  if (!user) throw new Error("Faça login para continuar.");
  return { Authorization: `Bearer ${await user.getIdToken()}` };
}

async function parse<T>(response: Response, fallback: string) {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}

/** Documentos do associado logado ou, para admin, de `memberId` (com imagens se `images`). */
export async function fetchDocuments(options: { memberId?: string; images?: boolean } = {}) {
  const params = new URLSearchParams();
  if (options.memberId) params.set("memberId", options.memberId);
  if (options.images) params.set("include", "image");
  const response = await fetch(`/api/documents?${params.toString()}`, {
    headers: await authHeaders(),
    cache: "no-store",
  });
  const data = await parse<Partial<DocumentsResponse>>(response, "Não foi possível carregar os documentos.");
  return data.items ?? [];
}

export async function uploadDocument(type: DocumentType, dataUrl: string) {
  try {
    const response = await fetch("/api/documents", {
      method: "PUT",
      headers: { ...(await authHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ type, dataUrl }),
    });
    await parse<{ ok: boolean }>(response, "Não foi possível enviar o documento.");
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Não foi possível enviar o documento.",
    };
  }
}

export async function removeDocument(type: DocumentType) {
  try {
    const response = await fetch(`/api/documents?type=${type}`, {
      method: "DELETE",
      headers: await authHeaders(),
    });
    await parse<{ ok: boolean }>(response, "Não foi possível remover o documento.");
    return { ok: true as const };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Não foi possível remover o documento.",
    };
  }
}
