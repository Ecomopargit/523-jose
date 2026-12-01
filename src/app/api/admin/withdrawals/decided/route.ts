import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAdminUser } from "@/lib/api-auth";
import { processWithdrawalEvent } from "@/lib/withdrawal-events";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 26;

/**
 * Chamado pelo painel/app logo depois que o admin muda o status de um ou mais saques:
 * registra quem decidiu e avisa o associado (push + e-mail). Repetir a chamada não duplica nada.
 */
export async function POST(request: NextRequest) {
  try {
    const { authUser, member } = await requireAdminUser(request);
    const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
    const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean).slice(0, 50) : [];
    if (!ids.length) return NextResponse.json({ error: "Informe os saques." }, { status: 400 });

    const actor = { id: authUser.uid, name: String(member?.nome || authUser.email || "Administrador") };
    let processed = 0;
    for (const id of ids) {
      if (await processWithdrawalEvent(id, actor)) processed += 1;
    }
    return NextResponse.json({ ok: true, processed });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível registrar a decisão." },
      { status: 500 },
    );
  }
}
