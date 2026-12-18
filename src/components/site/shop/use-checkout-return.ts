import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import { getCheckoutStatus } from "@/lib/site/shop/account/unpaid-orders.functions";
import {
  CHECKOUT_POLL_INTERVAL_MS,
  CHECKOUT_POLL_WINDOW_MS,
  ReturnView,
  returnViewOf,
  shouldKeepPolling,
} from "@/lib/site/shop/checkout-return";

const STATUS_FAILED = "checkout_status_failed";

export const useCheckoutReturn = (enabled: boolean, requestedId: string | null) => {
  const startedAt = useRef(Date.now());
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const remaining = Math.max(0, CHECKOUT_POLL_WINDOW_MS - (Date.now() - startedAt.current));
    const timer = setTimeout(() => setTimedOut(true), remaining);
    return () => clearTimeout(timer);
  }, [enabled]);

  const query = useQuery({
    queryKey: [QueryKey.ShopCheckoutStatus, requestedId],
    enabled: enabled && requestedId !== null,
    queryFn: async () => {
      const result = await getCheckoutStatus({ data: { checkoutId: requestedId ?? "" } });
      if (!result.ok) throw new Error(STATUS_FAILED);
      return result;
    },
    refetchInterval: (state) =>
      state.state.data === undefined && state.state.status === "error"
        ? false
        : shouldKeepPolling(state.state.data?.phase ?? null, Date.now() - startedAt.current)
          ? CHECKOUT_POLL_INTERVAL_MS
          : false,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const phase = query.data?.phase ?? null;
  const unavailable = query.isError && query.data === undefined;
  const view: ReturnView =
    !enabled || requestedId === null || query.isPending
      ? ReturnView.Unavailable
      : returnViewOf(phase, timedOut ? CHECKOUT_POLL_WINDOW_MS : 0, unavailable);
  return { view, checkoutId: query.data?.checkoutId ?? null, phase };
};
