import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser, requireAuthUser } from "@/lib/api-auth";
import { documentDocId, listMemberDocuments } from "@/lib/documents";
import { isDocumentType, type DocumentsResponse } from "@/lib/documents-types";
import { validateImageDataUrl } from "@/lib/documents-validate";
import { adminDb } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

class DocumentError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function errorResponse(error: unknown, fallback: string) {
  if (error instanceof DocumentError || error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json(
    { error: error instanceof Error ? error.message : fallback },
    { status: 500 },
  );
}

const noStore = { "Cache-Control": "no-store" };

/**
 * Documentos do associado.
 * - Associado: os próprios.
 * - Admin: `?memberId=ID`. `?include=image` traz também as imagens.
 */
export async function GET(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const params = new URL(request.url).searchParams;
    const requested = params.get("memberId")?.trim() || "";
    const memberId = requested || authUser.uid;
    if (memberId !== authUser.uid) await requireAdminUser(request);

    const items = await listMemberDocuments(memberId, params.get("include") === "image");
    return NextResponse.json({ items } satisfies DocumentsResponse, { headers: noStore });
  } catch (error) {
    return errorResponse(error, "Não foi possível carregar os documentos.");
  }
}

/** Associado envia (ou troca) um documento. Corpo: `{ type, dataUrl }`. */
export async function PUT(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const body = (await request.json().catch(() => ({}))) as { type?: unknown; dataUrl?: unknown };

    if (!isDocumentType(body.type)) throw new DocumentError("Tipo de documento inválido.", 400);
    const image = validateImageDataUrl(body.dataUrl);
    if (!image.ok) throw new DocumentError(image.error, 400);

    const member = await adminDb.collection("users").doc(authUser.uid).get();
    if (!member.exists) throw new DocumentError("Associado não encontrado.", 404);

    await adminDb
      .collection("memberDocuments")
      .doc(documentDocId(authUser.uid, body.type))
      .set({
        memberId: authUser.uid,
        type: body.type,
        mimeType: image.mimeType,
        dataUrl: body.dataUrl as string,
        sizeBytes: image.sizeBytes,
        uploadedAt: FieldValue.serverTimestamp(),
      });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Não foi possível salvar o documento.");
  }
}

/** Associado remove um documento próprio: `?type=cnh`. */
export async function DELETE(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const type = new URL(request.url).searchParams.get("type");
    if (!isDocumentType(type)) throw new DocumentError("Tipo de documento inválido.", 400);
    await adminDb.collection("memberDocuments").doc(documentDocId(authUser.uid, type)).delete();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Não foi possível remover o documento.");
  }
}
