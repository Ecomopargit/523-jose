import { auth } from "@/lib/firebase";

/** GET autenticado (token do Firebase) em uma rota de admin da API. */
export async function adminGet<T>(path: string, fallback = "Não foi possível carregar os dados."): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Faça login para continuar.");
  const response = await fetch(path, {
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}
