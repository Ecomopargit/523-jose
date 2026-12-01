import { Resend } from "resend";

import { adminDb } from "@/lib/firebase-admin";
import { getUserPushTokens, sendExpoPush } from "@/lib/push";

/**
 * Avisos ao associado sobre crédito e saque: notificação no app (push) e e-mail.
 * Cada canal é independente: se um falhar (ou não estiver configurado) o outro segue.
 */

export type MemberNotice = {
  title: string;
  body: string;
  /** Dados repassados ao app (ex.: tipo e id do pedido). */
  data?: Record<string, string>;
};

export type NotifyResult = { push: number; email: boolean; errors: string[] };

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

async function sendEmail(to: string, notice: MemberNotice) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { sent: false as const, reason: "missing_resend_key" };
  const from = process.env.RESEND_FROM_EMAIL?.trim() || "ECOMOPAR <onboarding@resend.dev>";
  const resend = new Resend(apiKey);
  const result = await resend.emails.send({
    from,
    to,
    subject: `${notice.title} — ECOMOPAR`,
    html: `
      <div style="font-family:Arial,sans-serif;color:#12241c;line-height:1.55;max-width:520px">
        <h2 style="margin:0 0 12px">${escapeHtml(notice.title)}</h2>
        <p style="margin:0 0 16px">${escapeHtml(notice.body).replace(/\n/g, "<br>")}</p>
        <p style="font-size:12px;color:#4b6357;margin:0">Você recebeu este aviso porque tem cadastro no ECOMOPAR. Veja os detalhes no app, em Movimentações.</p>
      </div>
    `,
  });
  if (result.error) throw new Error(result.error.message || "Falha ao enviar e-mail.");
  return { sent: true as const };
}

/** Envia o aviso por push e e-mail. Nunca lança: devolve o que foi enviado e os erros. */
export async function notifyMember(memberId: string, notice: MemberNotice): Promise<NotifyResult> {
  const result: NotifyResult = { push: 0, email: false, errors: [] };
  let email = "";
  try {
    const snap = await adminDb.collection("users").doc(memberId).get();
    email = snap.exists ? String(snap.data()?.email ?? "").trim() : "";
  } catch (error) {
    result.errors.push(`usuário: ${error instanceof Error ? error.message : "erro"}`);
  }

  try {
    const tokens = await getUserPushTokens(memberId);
    if (tokens.length) {
      const sent = await sendExpoPush([
        { to: tokens, title: notice.title, body: notice.body, data: notice.data, sound: "default", priority: "high" },
      ]);
      result.push = sent.sent;
    }
  } catch (error) {
    result.errors.push(`push: ${error instanceof Error ? error.message : "erro"}`);
  }

  if (email) {
    try {
      const sent = await sendEmail(email, notice);
      result.email = sent.sent;
    } catch (error) {
      result.errors.push(`e-mail: ${error instanceof Error ? error.message : "erro"}`);
    }
  }
  return result;
}

type CreditNoticeInput = { value: number; adminNote?: string; id: string };

export function creditNotice(action: "aprovar" | "liberar" | "recusar", input: CreditNoticeInput): MemberNotice {
  const data = { type: "credit", id: input.id };
  if (action === "aprovar") {
    return {
      title: "Crédito aprovado",
      body: `Seu pedido de crédito de ${brl(input.value)} foi aprovado. Em breve enviaremos o PIX.`,
      data,
    };
  }
  if (action === "liberar") {
    return {
      title: "Crédito liberado",
      body: `O PIX de ${brl(input.value)} do seu crédito foi enviado. Confira na sua conta.`,
      data,
    };
  }
  return {
    title: "Pedido de crédito recusado",
    body: `Seu pedido de crédito de ${brl(input.value)} foi recusado.${input.adminNote ? `\nMotivo: ${input.adminNote}` : ""}`,
    data,
  };
}

export function withdrawalNotice(
  status: "pago" | "rejeitado",
  input: { value: number; adminNote?: string; id: string; pixKey?: string },
): MemberNotice {
  const data = { type: "withdrawal", id: input.id };
  if (status === "pago") {
    return {
      title: "Saque pago",
      body: `O PIX de ${brl(input.value)} do seu saque foi enviado${input.pixKey ? ` para a chave ${input.pixKey}` : ""}.`,
      data,
    };
  }
  return {
    title: "Saque recusado",
    body: `Seu pedido de saque de ${brl(input.value)} foi recusado. O valor continua disponível no seu saldo.${input.adminNote ? `\nMotivo: ${input.adminNote}` : ""}`,
    data,
  };
}
