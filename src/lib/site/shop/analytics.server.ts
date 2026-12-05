import { AnalyticsEvent } from "@/lib/shared/analytics/events";
import { countSafely, type AnalyticsRpc } from "@/lib/shared/jobs/analytics-count";
import { ServiceRpc, serviceRpc } from "@/lib/shared/supabase/service.server";
import type { CartResult } from "@/lib/site/shop/cart-core.server";

const defaultRpc: AnalyticsRpc = (name, args) => serviceRpc(name, args);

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
