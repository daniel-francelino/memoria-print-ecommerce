import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { clientIp } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import {
  REVIEW_LIST_FAILED_CACHE_CONTROL,
  createReviewAggregateReader,
  createReviewListRunner,
  reviewListCacheControl,
  reviewListInputSchema,
  type PublicReviewPage,
} from "@/lib/site/shop/review-public";

const runReviewList = createReviewListRunner({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  now: () => Date.now(),
});

export const readReviewAggregate = createReviewAggregateReader({
  rpc: (name, args) => serviceRpc(name, args),
  now: () => Date.now(),
});

export const getProductReviews = createServerFn({ method: "GET" })
  .validator(reviewListInputSchema)
  .handler(async ({ data }): Promise<{ reviews: PublicReviewPage | null }> => {
    const ip = clientIp();
    let ipHash: string | null = null;
    try {
      ipHash = ip ? await hashIp(ip) : null;
    } catch {
      ipHash = null;
    }
    const outcome = await runReviewList(data.productId, data.page, ipHash);
    setResponseHeader(
      "Cache-Control",
      outcome.cacheable ? reviewListCacheControl(Date.now()) : REVIEW_LIST_FAILED_CACHE_CONTROL,
    );
    return { reviews: outcome.data };
  });
