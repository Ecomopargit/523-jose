import { auth } from "@/lib/firebase";

/** Pede ao servidor para conferir os PIX recentes do associado. Silencioso: nunca lança. */
export async function reconcileMyPayments() {
  try {
    const user = auth.currentUser;
    if (!user) return { approved: 0 };
    const response = await fetch("/api/payments/reconcile", {
      method: "POST",
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
    });
    if (!response.ok) return { approved: 0 };
    const data = (await response.json().catch(() => ({}))) as { approved?: number };
    return { approved: Number(data.approved || 0) };
  } catch {
    return { approved: 0 };
  }
}
