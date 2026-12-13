import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { AnalyticsEvent } from "@/lib/shared/analytics/events";
import { runInBackground } from "@/lib/shared/jobs/background.server";
import { denied, type Result } from "@/lib/shared/server-utils";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { countAccountGate } from "@/lib/site/shop/analytics.server";
import { isSameOrigin, readCartToken } from "@/lib/site/shop/cart-cookie";
import { callCart, hashOf, ipHashOf, MINUTE } from "@/lib/site/shop/cart-core.server";
import { allowed } from "@/lib/site/shop/rate-limit";

const GATE_PER_IP = 30;

const requestOrNull = (): Request | null => {
  try {
    return getRequest();
  } catch {
    return null;
  }
};

export const noteCheckoutGate = createServerFn({ method: "POST" }).handler(
  async (): Promise<Result> => {
    if (!isSameOrigin()) return denied;
    const token = readCartToken();
    if (!token) return { ok: true };
    const ipHash = await ipHashOf();
    runInBackground(async () => {
      if (!ipHash || !(await allowed(`gate:seen:${ipHash}`, GATE_PER_IP, MINUTE))) return;
      const read = await callCart(ServiceRpc.ShopCartGet, { p_token_hash: await hashOf(token) });
      if (read.ok) await countAccountGate(AnalyticsEvent.AccountGateSeen, read.cart.marketId);
    }, requestOrNull());
    return { ok: true };
  },
);
