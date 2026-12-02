import { NextRequest, NextResponse } from "next/server";

import { requireAuthUser } from "@/lib/api-auth";
import { assertCpfAvailable } from "@/lib/cpf-unique";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Confere se o CPF já existe (sem se importar com pontos/hífen).
 * No cadastro: sem token. Na edição de perfil: com token, ignora o próprio CPF.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { cpf?: string };
    let excludeUid = "";
    try {
      excludeUid = (await requireAuthUser(request)).uid;
    } catch {
      // cadastro público
    }
    const result = await assertCpfAvailable(body.cpf ?? "", excludeUid);
    if (!result.ok) {
      return NextResponse.json({ available: false, error: result.error }, { status: 409 });
    }
    return NextResponse.json({ available: true, cpf: result.formatted });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível validar o CPF." },
      { status: 500 },
    );
  }
}
