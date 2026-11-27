"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User } from "firebase/auth";
import { reconcileMyPayments } from "@/lib/payments-reconcile-client";
import {
  fetchMemberByUid,
  logoutMember,
  subscribeAuth,
  type MemberProfile,
} from "@/lib/member-store";

type AuthContextValue = {
  ready: boolean;
  user: User | null;
  member: MemberProfile | null;
  isAdmin: boolean;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [member, setMember] = useState<MemberProfile | null>(null);

  const loadProfile = useCallback(async (u: User | null) => {
    if (!u) {
      setMember(null);
      return;
    }
    try {
      const profile = await fetchMemberByUid(u.uid);
      setMember(profile);
    } catch (err) {
      console.error("Falha ao carregar perfil Firestore:", err);
      setMember(null);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setReady(false);
      setUser(u);
      void (async () => {
        try {
          await loadProfile(u);
        } finally {
          setReady(true);
        }
      })();
    });
    return () => unsub();
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    await loadProfile(user);
  }, [loadProfile, user]);

  // Rede de segurança dos PIX: ao entrar e ao voltar para a aba (ex.: depois de pagar no app do banco),
  // confere no servidor se algum pagamento recente ficou sem crédito.
  const memberId = member?.role === "admin" ? null : (member?.id ?? null);
  useEffect(() => {
    if (!user || !memberId) return;
    let last = 0;
    let running = false;
    const run = async () => {
      if (running || Date.now() - last < 20_000) return;
      running = true;
      last = Date.now();
      try {
        const { approved } = await reconcileMyPayments();
        if (approved > 0) await loadProfile(user);
      } finally {
        running = false;
      }
    };
    void run();
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user, memberId, loadProfile]);

  const logout = useCallback(async () => {
    await logoutMember();
    setMember(null);
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user,
      member,
      isAdmin: member?.role === "admin",
      refreshProfile,
      logout,
    }),
    [ready, user, member, refreshProfile, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
