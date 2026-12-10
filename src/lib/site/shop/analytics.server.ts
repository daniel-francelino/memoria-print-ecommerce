import { AnalyticsEvent } from "@/lib/shared/analytics/events";
import { classifyCountry } from "@/lib/shared/analytics/render-classify";
import { countSafely, type AnalyticsRpc } from "@/lib/shared/jobs/analytics-count";
import { ServiceRpc, serviceRpc } from "@/lib/shared/supabase/service.server";
import type { CartResult } from "@/lib/site/shop/cart-core.server";

export type AccountGateEvent =
  typeof AnalyticsEvent.AccountGateSeen | typeof AnalyticsEvent.AccountGateDone;

const defaultRpc: AnalyticsRpc = (name, args) => serviceRpc(name, args);

export const countAddToBagCountry = async (
  rawCountry: string | null,
  result: CartResult,
  rpc: AnalyticsRpc = defaultRpc,
): Promise<void> => {
  try {
    if (!result.ok || !result.cart) return;
    await countSafely(rpc, ServiceRpc.ShopBagCountryCount, {
      p_country: classifyCountry(rawCountry),
    });
  } catch {
    return undefined;
  }
};

export const countAccountGate = async (
  event: AccountGateEvent,
  marketId: string,
  rpc: AnalyticsRpc = defaultRpc,
): Promise<void> => {
  try {
    await countSafely(rpc, ServiceRpc.ShopAnalyticsCount, {
      p_event: event,
      p_market: marketId,
      p_product: null,
      p_language: null,
    });
  } catch {
    return undefined;
  }
};

export const GATE_DONE_LIMIT = 1;
export const GATE_DONE_WINDOW = "1 day";

export type GateDoneDeps = {
  allow: (key: string, limit: number, window: string) => Promise<boolean>;
  rpc?: AnalyticsRpc;
};

export const countAccountGateDone = async (
  cartHash: string | null,
  marketId: string,
  deps: GateDoneDeps,
): Promise<void> => {
  try {
    if (!cartHash) return;
    if (!(await deps.allow(`gate:done:${cartHash}`, GATE_DONE_LIMIT, GATE_DONE_WINDOW))) return;
    await countAccountGate(AnalyticsEvent.AccountGateDone, marketId, deps.rpc);
  } catch {
    return undefined;
  }
};

export const countAddToBag = async (
  marketId: string,
  variantId: string,
  result: CartResult,
  rpc: AnalyticsRpc = defaultRpc,
): Promise<void> => {
  try {
    if (!result.ok || !result.cart) return;
    const product = result.cart.items.find((item) => item.variantId === variantId)?.productId;
    if (!product) return;
    await countSafely(rpc, ServiceRpc.ShopAnalyticsCount, {
      p_event: AnalyticsEvent.AddToBag,
      p_market: marketId,
      p_product: product,
      p_language: null,
    });
  } catch {
    return undefined;
  }
};
