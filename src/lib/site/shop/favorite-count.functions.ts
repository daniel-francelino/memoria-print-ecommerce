import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { clientIp } from "@/lib/site/shop/cart-cookie";
import {
  FAVORITE_COUNT_FAILED_CACHE_CONTROL,
  createFavoriteCountRunner,
  favoriteCountCacheControl,
  favoriteCountInputSchema,
} from "@/lib/site/shop/favorite-count";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const runFavoriteCount = createFavoriteCountRunner({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  now: () => Date.now(),
});

export const getProductFavoriteCount = createServerFn({ method: "GET" })
  .validator(favoriteCountInputSchema)
  .handler(async ({ data }): Promise<{ count: number | null }> => {
    const ip = clientIp();
    let ipHash: string | null = null;
    try {
      ipHash = ip ? await hashIp(ip) : null;
    } catch {
      ipHash = null;
    }
    const outcome = await runFavoriteCount(data.productId, ipHash);
    setResponseHeader(
      "Cache-Control",
      outcome.cacheable
        ? favoriteCountCacheControl(Date.now())
        : FAVORITE_COUNT_FAILED_CACHE_CONTROL,
    );
    return { count: outcome.count };
  });
