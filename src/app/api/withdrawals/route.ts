import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";

import { AuthError, requireAuthUser } from "@/lib/api-auth";
import { adminDb } from "@/lib/firebase-admin";
import { OPEN_WITHDRAWAL_STATUSES } from "@/lib/movements";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

class WithdrawalError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const formatBrl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuthUser(request);
    const body = (await request.json()) as {
      value?: number;
      pixKey?: string;
      note?: string;
    };
    const value = Number(body.value);
    if (!Number.isFinite(value) || value < 10) {
      return NextResponse.json({ error: "O saque mínimo é de R$ 10,00." }, { status: 400 });
    }
    if (!body.pixKey?.trim()) {
      return NextResponse.json({ error: "Informe uma chave PIX." }, { status: 400 });
    }

    const valueCents = Math.round(value * 100);
    const pixKey = body.pixKey.trim();
    const note = body.note?.trim() || "";

    const userRef = adminDb.collection("users").doc(authUser.uid);
    const withdrawalsQuery = adminDb
      .collection("withdrawals")
      .where("memberId", "==", authUser.uid);
    const ref = adminDb.collection("withdrawals").doc();

    // Conferência e criação na mesma transação: dois pedidos simultâneos não
    // conseguem ultrapassar o saldo.
    await adminDb.runTransaction(async (tx) => {
      const [userSnap, withdrawalsSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(withdrawalsQuery),
      ]);
      if (!userSnap.exists) {
        throw new WithdrawalError("Associado não encontrado.", 404);
      }
      const member = userSnap.data()!;

      const lockedUntil = member.withdrawalLockedUntil
        ? new Date(String(member.withdrawalLockedUntil))
        : null;
      if (member.aderiuIndicacao && lockedUntil && lockedUntil.getTime() > Date.now()) {
        throw new WithdrawalError(
          `Sua campanha possui carência de 90 dias. Saques serão liberados em ${lockedUntil.toLocaleDateString("pt-BR")}.`,
          403,
        );
      }

      const grossCents = Math.round(
        (Number(member.saldoDisponivel || 0) + Number(member.saldoBonus || 0)) * 100,
      );
      const openCents = withdrawalsSnap.docs.reduce((sum, doc) => {
        const data = doc.data();
        return OPEN_WITHDRAWAL_STATUSES.includes(String(data.status))
          ? sum + Math.round(Number(data.value || 0) * 100)
          : sum;
      }, 0);
      const availableCents = Math.max(0, grossCents - openCents);

      if (valueCents > availableCents) {
        const parts = [
          availableCents > 0
            ? `Saldo insuficiente. Você pode sacar no máximo ${formatBrl(availableCents / 100)}.`
            : "Você não tem saldo disponível para saque.",
        ];
        if (openCents > 0) {
          parts.push(`${formatBrl(openCents / 100)} já estão em pedidos de saque em andamento.`);
        }
        throw new WithdrawalError(parts.join(" "), 400);
      }

      tx.set(ref, {
        memberId: authUser.uid,
        memberName: String(member.nome || "Associado"),
        memberCpf: String(member.cpf || ""),
        value: valueCents / 100,
        pixKey,
        note,
        status: "solicitado",
        requestedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        adminNote: "",
      });
    });

    return NextResponse.json({ ok: true, id: ref.id });
  } catch (error) {
    if (error instanceof WithdrawalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível registrar o saque." },
      { status: 500 },
    );
  }
}
