import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser, requireAuthUser } from "@/lib/api-auth";
import { listMovements } from "@/lib/movements";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Histórico de movimentações.
 * - Associado: sempre as próprias.
 * - Admin: `?memberId=ID` para um associado ou `?scope=all` para todos.
 */
export async function GET(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const params = new URL(request.url).searchParams;
    const requested = params.get("memberId")?.trim() || "";
    const wantsAll = params.get("scope") === "all";
    const limit = Number(params.get("limit")) || undefined;

    let memberId: string | undefined = authUser.uid;
    if (wantsAll || (requested && requested !== authUser.uid)) {
      await requireAdminUser(request);
      memberId = requested || undefined;
    }

    const result = await listMovements({ memberId, limit });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível carregar as movimentações." },
      { status: 500 },
    );
  }
}
