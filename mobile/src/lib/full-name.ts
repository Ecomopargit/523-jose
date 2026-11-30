/**
 * Nome completo: só letras (com acentos), espaço, apóstrofo e hífen.
 * Sem números, "@", "*" ou qualquer outro símbolo. Evita que o e-mail seja digitado no lugar do nome.
 */

const PARTICLES = new Set(["e", "de", "da", "do", "das", "dos", "di", "du", "del", "van", "von", "bin"]);

/** Remove, enquanto a pessoa digita, tudo que não pode ficar em um nome. */
export function sanitizeFullName(raw: string): string {
  return raw
    .replace(/[’`´]/g, "'")
    .replace(/[^\p{L}\s'-]/gu, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^\s+/, "")
    .slice(0, 80);
}

/** Retorna a mensagem de erro, ou string vazia quando o nome é válido. */
export function validateFullName(raw: string): string {
  const name = raw.trim();
  if (!name) return "Informe seu nome completo.";
  if (name.includes("@")) {
    return "Aqui vai o seu nome completo, não o e-mail. O e-mail é informado na etapa da conta.";
  }
  if (/\d/.test(name)) return "O nome não pode ter números.";
  if (/[^\p{L}\s'-]/u.test(name)) {
    return "Use só letras no nome. Não use símbolos como * ou @.";
  }
  const words = name.split(/\s+/);
  if (words.length < 2) return "Informe nome e sobrenome (nome completo).";
  const real = words.filter((word) => !PARTICLES.has(word.toLowerCase()));
  if (real.length < 2 || real.some((word) => word.replace(/['-]/g, "").length < 2)) {
    return "Informe nome e sobrenome (nome completo).";
  }
  if (name.length > 80) return "O nome está muito longo.";
  return "";
}
