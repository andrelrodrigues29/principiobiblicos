import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Access } from "@shared/access";
import type { Campus, Me } from "@shared/types";
import { api, ApiError, setUnauthorizedHandler } from "./api";
import { useLocalStorage } from "./hooks";

interface AuthCtx {
  me: Me | null;
  access: Access;
  loading: boolean;
  campus: Campus | null;
  setCampusId: (id: number) => void;
  /** Atalho: pode `perm` na sede selecionada? */
  can: (perm: string) => boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);
const NO_ACCESS = new Access(false, []);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [campusId, setCampusId] = useLocalStorage<number | null>("campusId", null);

  const refresh = useCallback(async () => {
    try {
      setMe(await api.get<Me>("/auth/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      else throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.post("/auth/logout");
    setMe(null);
  }, []);

  const value = useMemo<AuthCtx>(() => {
    const access = me ? new Access(me.isSuperadmin, me.grants) : NO_ACCESS;
    const campus = me?.campuses.find((c) => c.id === campusId) ?? me?.campuses[0] ?? null;
    return {
      me,
      access,
      loading,
      campus,
      setCampusId,
      can: (perm) => access.can(perm, campus?.id ?? null),
      refresh,
      logout,
    };
  }, [me, loading, campusId, setCampusId, refresh, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("AuthProvider ausente");
  return c;
}
