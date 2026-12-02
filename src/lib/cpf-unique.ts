import { cpfDigits, formatCpf, isValidCpf } from "@/lib/cpf";
import { adminDb } from "@/lib/firebase-admin";

/**
 * Verifica se o CPF já está em uso, independentemente da máscara
 * (12345678901 e 123.456.789-01 contam como o mesmo).
 */
export async function findMemberIdByCpf(cpf: string, excludeUid = "") {
  const digits = cpfDigits(cpf);
  if (!isValidCpf(digits)) return null;

  const formatted = formatCpf(digits);
  const [byDigits, byFormatted, byRaw] = await Promise.all([
    adminDb.collection("users").where("cpfDigits", "==", digits).limit(5).get(),
    adminDb.collection("users").where("cpf", "==", formatted).limit(5).get(),
    adminDb.collection("users").where("cpf", "==", digits).limit(5).get(),
  ]);

  const ids = new Set<string>();
  for (const snap of [byDigits, byFormatted, byRaw]) {
    for (const doc of snap.docs) {
      if (doc.id !== excludeUid) ids.add(doc.id);
    }
  }
  return ids.size ? [...ids][0]! : null;
}

export async function assertCpfAvailable(cpf: string, excludeUid = "") {
  const digits = cpfDigits(cpf);
  if (!isValidCpf(digits)) {
    return { ok: false as const, error: "CPF inválido. Confira os 11 dígitos.", digits: "", formatted: "" };
  }
  const taken = await findMemberIdByCpf(digits, excludeUid);
  if (taken) {
    return {
      ok: false as const,
      error: "Este CPF já está cadastrado. Use o e-mail da conta existente ou fale com o suporte.",
      digits,
      formatted: formatCpf(digits),
    };
  }
  return { ok: true as const, digits, formatted: formatCpf(digits) };
}
