import { auth } from "./firebase";

export function apiBase() {
  const url = (process.env.EXPO_PUBLIC_API_URL || "https://ecomopar-523.netlify.app").trim();
  return url.replace(/\/$/, "");
}

/** Chamada autenticada à API do ECOMOPAR (token do Firebase), com erros em português. */
export async function call<T>(path: string, init: RequestInit = {}, fallback: string): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Faça login para continuar.");
  const controller = new AbortController();
  // A primeira chamada ao servidor de desenvolvimento compila a rota e pode demorar.
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(`${apiBase()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${await user.getIdToken()}`,
        ...(init.body ? { "Content-Type": "application/json" } : null),
      },
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) {
      if (response.status === 404 && !data.error) {
        throw new Error("Este recurso ainda não está disponível no servidor. Atualize o servidor e tente de novo.");
      }
      throw new Error(data.error || fallback);
    }
    return data;
  } catch (error) {
    const name = (error as { name?: string }).name;
    const message = error instanceof Error ? error.message : "";
    // Cada runtime nomeia o aborto de um jeito ("AbortError", "Aborted", "...has been canceled").
    if (name === "AbortError" || /abort|cancel/i.test(message)) {
      throw new Error("O servidor demorou para responder. Verifique se ele está ligado e tente novamente.");
    }
    if (error instanceof TypeError || /network request failed|fetch failed/i.test(message)) {
      throw new Error("Não foi possível conectar ao servidor. Verifique sua conexão e se o servidor está ligado.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
