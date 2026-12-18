import { createServerFn } from "@tanstack/react-start";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore } from "@/lib/site/shop/account/account-cookie";
import { clientIp, isSameOrigin } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import {
  runReviewDelete,
  runReviewPeek,
  runReviewSubmit,
  type ReviewCaller,
  type ReviewDeps,
} from "@/lib/site/shop/review";
import {
  ReviewFormStatus,
  reviewDeleteInputSchema,
  reviewPeekInputSchema,
  reviewSubmitInputSchema,
  type ReviewDeleteOutput,
  type ReviewPeekOutput,
  type ReviewSubmitOutput,
} from "@/lib/site/shop/review-types";

const buildDeps = (): ReviewDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  hmac: async (value) => (await hashIp(value)) ?? "",
});

const callerOf = async (): Promise<ReviewCaller | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  if (!ip) return null;
  const ipHash = await hashIp(ip);
  return ipHash ? { ipHash } : null;
};

export const peekReview = createServerFn({ method: "POST" })
  .validator(reviewPeekInputSchema)
  .handler(async ({ data }): Promise<ReviewPeekOutput> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { status: ReviewFormStatus.Invalid };
    return runReviewPeek(buildDeps(), caller, data);
  });

export const submitReview = createServerFn({ method: "POST" })
  .validator(reviewSubmitInputSchema)
  .handler(async ({ data }): Promise<ReviewSubmitOutput> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { status: ReviewFormStatus.Invalid };
    return runReviewSubmit(buildDeps(), caller, data);
  });

export const deleteOwnReview = createServerFn({ method: "POST" })
  .validator(reviewDeleteInputSchema)
  .handler(async ({ data }): Promise<ReviewDeleteOutput> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { status: ReviewFormStatus.Invalid };
    return runReviewDelete(buildDeps(), caller, data);
  });
