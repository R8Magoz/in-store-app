import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AuthPolicy, User } from '../api/client';
import { authApi } from '../api/client';

const defaultPolicy: AuthPolicy = { testMode: false, minLength: 10 };

type Ctx = {
  user: User | null;
  loading: boolean;
  policy: AuthPolicy;
  refresh: () => Promise<void>;
  setUser: (u: User | null) => void;
};

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [policy, setPolicy] = useState<AuthPolicy>(defaultPolicy);

  const refresh = useCallback(async () => {
    try {
      const { user: u } = await authApi.me();
      setUser(u);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    authApi
      .policy()
      .then((p) => {
        if (!cancelled) setPolicy(p);
      })
      .catch(() => {
        if (!cancelled) setPolicy(defaultPolicy);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ user, loading, policy, refresh, setUser }),
    [user, loading, policy, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}
