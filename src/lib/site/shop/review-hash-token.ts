import { REVIEW_TOKEN_PARAM } from "@/lib/shared/content/store-paths";
import { reviewTokenOf } from "@/lib/site/shop/review-draft";

export const reviewTokenFromHash = (hash: string): string | null =>
  reviewTokenOf(new URLSearchParams(hash.replace(/^#/, "")).get(REVIEW_TOKEN_PARAM) ?? undefined);
