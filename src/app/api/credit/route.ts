import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser, requireAuthUser } from "@/lib/api-auth";
import {
  computeEligibility,
  isOpenStatus,
  listAllCredits,
  listMemberCredits,
  memberSnapshot,
} from "@/lib/credit";
import {
  CREDIT_MAX,
  CREDIT_MIN,
  type CreditListResponse,
} from "@/lib/credit-types";
import { listDocumentTypes } from "@/lib/documents";
import { parseLocation } from "@/lib/location-types";
import { adminDb } from "@/lib/firebase-admin";
import { assessMember } from "@/lib/risk";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

class CreditError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const formatBrl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function errorResponse(error: unknown, fallback: string) {
  if (error instanceof CreditError || error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json(
    { error: error instanceof Error ? error.message : fallback },
    { status: 500 },
  );
}

/**
 * Pedidos de crédito.
 * - Associado: os próprios pedidos + elegibilidade.
 * - Admin: `?scope=all` (todos) ou `?memberId=ID` (um associado, com dados dele).
 */
export async function GET(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const params = new URL(request.url).searchParams;
    const requested = params.get("memberId")?.trim() || "";
    const wantsAll = params.get("scope") === "all";

    if (wantsAll) {
      await requireAdminUser(request);
      const items = await listAllCredits(Number(params.get("limit")) || undefined);
      return NextResponse.json({ items } satisfies CreditListResponse);
    }

    const memberId = requested || authUser.uid;
    if (memberId !== authUser.uid) await requireAdminUser(request);

    const [items, userSnap, documentTypes] = await Promise.all([
      listMemberCredits(memberId),
      adminDb.collection("users").doc(memberId).get(),
      listDocumentTypes(memberId),
    ]);
    if (!userSnap.exists) throw new CreditError("Associado não encontrado.", 404);

    const open = items.find((item) => isOpenStatus(item.status));
    const isAdminView = memberId !== authUser.uid;
    const risk = isAdminView
      ? await assessMember(memberId, userSnap.data()!, {
          documentTypes,
          requestLocation: (open ?? items[0])?.location ?? null,
        }).catch(() => undefined)
      : undefined;
    const response: CreditListResponse = {
      items,
      eligibility: computeEligibility(userSnap.data()!, open?.id ?? null, documentTypes),
      member: isAdminView ? memberSnapshot(memberId, userSnap.data()!) : undefined,
      risk,
    };
    return NextResponse.json(response);
  } catch (error) {
    return errorResponse(error, "Não foi possível carregar os pedidos de crédito.");
  }
}

/** Associado solicita crédito (máximo R$ 500,00 por pedido). */
export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const body = (await request.json().catch(() => ({}))) as {
      value?: number;
      pixKey?: string;
      reason?: string;
    };

    const value = Number(body.value);
    if (!Number.isFinite(value) || value <= 0) {
      throw new CreditError("Informe o valor do crédito.", 400);
    }
    const valueCents = Math.round(value * 100);
    if (valueCents < CREDIT_MIN * 100) {
      throw new CreditError(`O crédito mínimo é de ${formatBrl(CREDIT_MIN)}.`, 400);
    }
    if (valueCents > CREDIT_MAX * 100) {
      throw new CreditError(`O valor máximo solicitável é de ${formatBrl(CREDIT_MAX)}.`, 400);
    }
    const pixKey = body.pixKey?.trim() || "";
    if (!pixKey) throw new CreditError("Informe uma chave PIX para receber o crédito.", 400);
    const reason = body.reason?.trim().slice(0, 500) || "";

    const userRef = adminDb.collection("users").doc(authUser.uid);
    const openQuery = adminDb.collection("creditRequests").where("memberId", "==", authUser.uid);
    const ref = adminDb.collection("creditRequests").doc();

    const documentTypes = await listDocumentTypes(authUser.uid);

    // Conferência e criação na mesma transação: dois pedidos simultâneos não passam.
    await adminDb.runTransaction(async (tx) => {
      const [userSnap, requestsSnap] = await Promise.all([tx.get(userRef), tx.get(openQuery)]);
      if (!userSnap.exists) throw new CreditError("Associado não encontrado.", 404);
      const member = userSnap.data()!;

      const open = requestsSnap.docs.find((doc) => isOpenStatus(doc.data().status));
      const eligibility = computeEligibility(member, open?.id ?? null, documentTypes);
      if (!eligibility.eligible) {
        throw new CreditError(eligibility.reasons.join(" "), 403);
      }

      tx.set(ref, {
        memberId: authUser.uid,
        memberName: String(member.nome || "Associado"),
        memberCpf: String(member.cpf || ""),
        memberEmail: String(member.email || authUser.email || ""),
        value: valueCents / 100,
        pixKey,
        reason,
        location: parseLocation(member.location),
        status: "solicitado",
        requestedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        decidedAt: null,
        decidedBy: "",
        decidedByName: "",
        adminNote: "",
      });
    });

    return NextResponse.json({ ok: true, id: ref.id });
  } catch (error) {
    return errorResponse(error, "Não foi possível registrar o pedido de crédito.");
  }
}
