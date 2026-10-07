import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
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

  const toggle = useCallback(async (id: string) => {
    if (!user) return;
    const was = ids.has(id);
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
  }, [ids, user]);

  const isFav = (id: string) => ids.has(id);

  return <FavCtx.Provider value={{ ids, loading, isFav, toggle, refresh }}>{children}</FavCtx.Provider>;
};

export const useFavorites = () => useContext(FavCtx);
