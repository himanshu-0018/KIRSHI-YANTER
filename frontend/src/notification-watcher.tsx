import React, { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth } from "./auth-context";
import { useToast } from "./toast";

/** Polls notifications while logged in and pops a toast for freshly-arrived
 *  unread notifications (e.g. a contact request being accepted / rejected). */
export const NotificationWatcher: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();
  const seen = useRef<Set<string>>(new Set());
  const primed = useRef(false);

  const q = useQuery({
    queryKey: ["notifications"],
    queryFn: api.notifications,
    enabled: !!user,
    refetchInterval: 12000,
  });

  // Reset state when the signed-in user changes.
  useEffect(() => {
    seen.current = new Set();
    primed.current = false;
  }, [user?.user_id]);

  useEffect(() => {
    const items = q.data || [];
    if (!primed.current) {
      // First successful load: remember everything, don't toast history.
      items.forEach((n: any) => seen.current.add(n.notif_id));
      if (q.isSuccess) primed.current = true;
      return;
    }
    // Toast the newest unseen unread notification only.
    const fresh = items.filter((n: any) => !seen.current.has(n.notif_id));
    fresh.forEach((n: any) => seen.current.add(n.notif_id));
    const latest = fresh.find((n: any) => !n.read) || fresh[0];
    if (latest) {
      const type = latest.type === "request_rejected" ? "error" : latest.type === "request_accepted" ? "success" : "info";
      toast.show(`${latest.title}`, type as any);
    }
  }, [q.data, q.isSuccess, toast]);

  return null;
};
