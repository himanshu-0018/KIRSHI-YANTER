import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { api } from "./api";
import { useAuth } from "./auth-context";

const FavCtx = createContext<{
  ids: Set<string>;
  loading: boolean;
  isFav: (id: string) => boolean;
  toggle: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}>({ ids: new Set(), loading: false, isFav: () => false, toggle: async () => {}, refresh: async () => {} });

export const FavoritesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) { setIds(new Set()); return; }
    setLoading(true);
    try {
      const r = await api.favoriteIds();
      setIds(new Set(r.ids));
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { refresh(); }, [refresh]);

  // Mirror of `ids` so `toggle` never depends on the set itself - otherwise its
  // identity changed on every tap and every card in the grid re-rendered.
  const idsRef = useRef(ids);
  idsRef.current = ids;

  const toggle = useCallback(async (id: string) => {
    if (!user) return;
    const was = idsRef.current.has(id);
    // optimistic
    setIds((prev) => {
      const n = new Set(prev);
      if (was) n.delete(id); else n.add(id);
      return n;
    });
    try {
      if (was) await api.removeFavorite(id);
      else await api.addFavorite(id);
    } catch {
      // rollback
      setIds((prev) => {
        const n = new Set(prev);
        if (was) n.add(id); else n.delete(id);
        return n;
      });
    }
  }, [user]);

  const isFav = useCallback((id: string) => ids.has(id), [ids]);

  const value = useMemo(
    () => ({ ids, loading, isFav, toggle, refresh }),
    [ids, loading, isFav, toggle, refresh],
  );

  return <FavCtx.Provider value={value}>{children}</FavCtx.Provider>;
};

export const useFavorites = () => useContext(FavCtx);
