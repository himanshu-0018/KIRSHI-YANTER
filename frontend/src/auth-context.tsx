import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useMemo,
} from "react";
import { AppState, type AppStateStatus } from "react-native";
import { api, getToken, clearToken, isAuthError } from "./api";

type User = {
  user_id: string;
  name: string;
  mobile: string;
  email: string;
  role: string;
  first_name?: string;
  last_name?: string;
  avatar?: string | null;
  address?: string | null;
  zip_code?: string | null;
  profile_completed?: boolean;
} | null;

const AuthCtx = createContext<{
  user: User;
  loading: boolean;
  /** True when the last session check could not reach the server. */
  offline: boolean;
  setUser: (u: User) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}>({
  user: null,
  loading: true,
  offline: false,
  setUser: () => {},
  refresh: async () => {},
  logout: async () => {},
});

/** A session is only ever discarded by an explicit `logout()` (the Logout button)
 *  or by the server saying the account is gone/banned (401/403).
 *
 *  Everything else — airplane mode, dead Wi-Fi, a backend deploy in progress, a
 *  native storage hiccup — keeps the stored token and the signed-in user intact,
 *  because the previous behaviour (any failed /auth/me ⇒ clearToken) is what made
 *  people get logged out after a few hours/days of not touching the app. */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const bootstrapped = useRef(false);
  const refreshing = useRef(false);

  /** Read the persisted session. Never clears the token on a network failure. */
  const hydrate = useCallback(async (): Promise<boolean> => {
    const token = await getToken();
    if (!token) {
      setUser(null);
      return false;
    }
    try {
      const me = await api.me();
      setUser(me);
      setOffline(false);
      return true;
    } catch (e) {
      if (isAuthError(e)) {
        // Server rejected the token (account deleted or banned) — this is the
        // only non-manual path that ends a session.
        await clearToken();
        setUser(null);
        setOffline(false);
        return false;
      }
      // Network/server problem: keep the user signed in so the app stays usable
      // offline instead of bouncing to Login.
      setOffline(true);
      return true;
    }
  }, []);

  /** Rotate the long-lived token so the session outlives any single expiry. */
  const rotate = useCallback(async () => {
    try {
      const d = await api.refreshSession();
      if (d?.user) setUser(d.user);
      setOffline(false);
    } catch (e) {
      if (isAuthError(e)) {
        await clearToken();
        setUser(null);
      }
      // Any other failure is ignored: the current token is still valid.
    }
  }, []);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const signedIn = await hydrate();
      if (signedIn) await rotate();
    } finally {
      refreshing.current = false;
      setLoading(false);
      bootstrapped.current = true;
    }
  }, [hydrate, rotate]);

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Coming back to the app after days: re-validate and silently extend the session.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state: AppStateStatus) => {
      if (state !== "active" || !bootstrapped.current) return;
      void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const logout = useCallback(async () => {
    await clearToken();
    setUser(null);
    setOffline(false);
  }, []);

  const value = useMemo(
    () => ({ user, loading, offline, setUser, refresh, logout }),
    [user, loading, offline, refresh, logout],
  );

  return (
    <AuthCtx.Provider value={value}>
      {children}
    </AuthCtx.Provider>
  );
};

export const useAuth = () => useContext(AuthCtx);
