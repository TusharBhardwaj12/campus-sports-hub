import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import { api, loadStoredToken, setAuthToken, setUnauthorizedHandler, TOKEN_KEY } from "@/src/api";
import { queryClient } from "@/src/query-client";
import { storage } from "@/src/utils/storage";

export type Role = "STUDENT" | "STAFF" | "ADMIN";
export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: string;
  avatar?: string;
  student_id?: string;
  staff_id?: string;
  department?: string;
  phone?: string;
  permissions?: string[];
};

type AuthCtx = {
  user: User | null | false; // null = checking, false = signed out
  login: (identifier: string, password: string, remember: boolean) => Promise<User>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | false>(null);

  const clear = useCallback(async () => {
    setAuthToken(null);
    await storage.secureRemove(TOKEN_KEY);
    queryClient.clear();
    setUser(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clear();
    });
    (async () => {
      const t = await loadStoredToken();
      if (!t) return setUser(false);
      try {
        setUser(await api<User>("/auth/me"));
      } catch {
        await clear();
      }
    })();
  }, [clear]);

  const login = useCallback(async (identifier: string, password: string, remember: boolean) => {
    const res = await api<{ access_token: string; user: User }>("/auth/login", {
      method: "POST",
      body: { identifier, password, remember },
    });
    setAuthToken(res.access_token);
    if (remember) await storage.secureSet(TOKEN_KEY, res.access_token);
    else await storage.secureRemove(TOKEN_KEY);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // token may already be invalid; local sign-out still proceeds
    }
    await clear();
  }, [clear]);

  return <Ctx.Provider value={{ user, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export function homeFor(role: Role) {
  return role === "STUDENT" ? "/(student)/home" : role === "STAFF" ? "/(staff)/dashboard" : "/(admin)/dashboard";
}
