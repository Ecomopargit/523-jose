import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser } from "@/lib/api-auth";
import { buildCash } from "@/lib/cash";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 26;

/** Painel de caixa: entrou × saiu × saldo (calculado e, quando possível, o real do Mercado Pago). */
export async function GET(request: NextRequest) {
  try {
    await requireAdminUser(request);
    return NextResponse.json(await buildCash());
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível montar o caixa." },
      { status: 500 },
    );
  }
}
