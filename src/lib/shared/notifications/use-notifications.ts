import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect } from "react";

import { useAuth } from "@/lib/shared/auth/use-auth";
import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";

import {
  getNotificationSummary,
  markAllRead,
  markRead,
  snoozeNotification,
} from "./notifications.functions";
import type { NotificationItem } from "./types";
import { isUnread } from "./types";

export const notificationsKey = ["notifications"] as const;

/** What the customer does on the order page: the notification takes the team to the tab about them. */
const customerKinds = new Set([
  "order.customer_message",
  "order.customer_response",
  "order.customer_upload",
]);

/**
 * Unread count and latest notifications. Kept fresh by Supabase Realtime (changes to the
 * user's own rows, filtered by RLS), with a slow poll as a fallback for dropped sockets.
 */
export const useNotificationSummary = () => {
  const userId = useAuth().user?.id;
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [...notificationsKey, "summary"],
    queryFn: () => getNotificationSummary(),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!userId) return;

    const supabase = getSupabaseBrowserClient();
    let channel: RealtimeChannel | undefined;
    let cancelled = false;

    async function subscribe() {
      const { data } = await supabase.auth.getSession();
      if (cancelled || !data.session) return;

      supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`notifications:${userId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          () => void queryClient.invalidateQueries({ queryKey: notificationsKey }),
        )
        .subscribe();
    }

    void subscribe();
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  return query;
};

/** Actions on notifications; each one refreshes every notification query. */
export const useNotificationActions = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: notificationsKey }),
    [queryClient],
  );

  const read = useCallback(
    async (ids: string[]) => {
      await markRead({ data: { ids } });
      await refresh();
    },
    [refresh],
  );

  const readAll = useCallback(async () => {
    await markAllRead();
    await refresh();
  }, [refresh]);

  const snooze = useCallback(
    async (id: string, until: "tomorrow" | "week") => {
      await snoozeNotification({ data: { id, until } });
      await refresh();
    },
    [refresh],
  );

  /** Marks it as read and goes to the linked record. */
  const open = useCallback(
    async (item: NotificationItem) => {
      if (isUnread(item)) await read([item.id]);
      if (item.link) {
        router.history.push(customerKinds.has(item.kind) ? `${item.link}?aba=cliente` : item.link);
      }
    },
    [read, router],
  );

  return { read, readAll, snooze, open };
};
