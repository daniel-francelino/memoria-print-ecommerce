import { z } from "zod";
import { REVIEW_MIN_COUNT_FOR_AVERAGE, REVIEW_PAGE_SIZE } from "@/lib/shared/reviews/constants";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

export const REVIEW_LIST_CACHE_SECONDS = 300;
export const REVIEW_LIST_RATE_LIMIT = 60;
export const REVIEW_LIST_RATE_WINDOW = "1 minute";
export const REVIEW_LIST_RATE_SCOPE = "review-list";
export const REVIEW_LIST_MEMORY_LIMIT = 500;
export const REVIEW_LIST_PAGE_MAX = 200;
export const REVIEW_LIST_FAILED_CACHE_CONTROL = "private, no-store";

export const reviewListInputSchema = z.strictObject({
  productId: z.string().uuid(),
  page: z.number().int().min(1).max(REVIEW_LIST_PAGE_MAX).default(1),
});

export type PublicReview = {
  rating: number;
  body: string;
  displayName: string | null;
  createdAt: string;
};

export type PublicReviewPage = {
  count: number;
  average: number | null;
  items: PublicReview[];
};

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string(),
  displayName: z.string().nullable(),
  createdAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
});

const answerSchema = z.object({
  count: z.number().int().nonnegative(),
  average: z.number().min(1).max(5).nullable(),
  items: z.array(reviewSchema).max(REVIEW_PAGE_SIZE),
});

export type ReviewListDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  now: () => number;
};

export type ReviewListOutcome = { data: PublicReviewPage | null; cacheable: boolean };

type Entry = { bucket: number; data: PublicReviewPage };

export const reviewBucket = (nowMs: number): number =>
  Math.floor(nowMs / 1000 / REVIEW_LIST_CACHE_SECONDS);

export const reviewListCacheControl = (nowMs: number): string => {
  const elapsed = Math.floor(nowMs / 1000) % REVIEW_LIST_CACHE_SECONDS;
  const seconds = REVIEW_LIST_CACHE_SECONDS - elapsed;
  return `public, max-age=${seconds}, s-maxage=${seconds}`;
};

const fetchPage = async (
  rpc: ReviewListDeps["rpc"],
  productId: string,
  page: number,
): Promise<PublicReviewPage | null> => {
  const parsed = answerSchema.safeParse(
    await rpc(ServiceRpc.ReviewPublicList, {
      p_product: productId,
      p_page: page,
      p_page_size: REVIEW_PAGE_SIZE,
    }),
  );
  return parsed.success ? parsed.data : null;
};

const createMemory = () => {
  const memory = new Map<string, Entry>();
  return {
    get: (key: string, bucket: number): PublicReviewPage | null => {
      const hit = memory.get(key);
      return hit && hit.bucket === bucket ? hit.data : null;
    },
    set: (key: string, entry: Entry) => {
      memory.delete(key);
      const oldest = memory.size >= REVIEW_LIST_MEMORY_LIMIT ? memory.keys().next() : null;
      if (oldest && !oldest.done) memory.delete(oldest.value);
      memory.set(key, entry);
    },
  };
};

export const createReviewListRunner = (deps: ReviewListDeps) => {
  const memory = createMemory();
  return async (
    productId: string,
    page: number,
    ipHash: string | null,
  ): Promise<ReviewListOutcome> => {
    const bucket = reviewBucket(deps.now());
    const key = `${productId}:${page}`;
    const hit = memory.get(key, bucket);
    if (hit) return { data: hit, cacheable: true };
    if (!ipHash) return { data: null, cacheable: false };
    try {
      const permitted = await deps.allowed(
        `${REVIEW_LIST_RATE_SCOPE}:ip:${ipHash}`,
        REVIEW_LIST_RATE_LIMIT,
        REVIEW_LIST_RATE_WINDOW,
      );
      if (!permitted) return { data: null, cacheable: false };
      const data = await fetchPage(deps.rpc, productId, page);
      if (!data) return { data: null, cacheable: false };
      memory.set(key, { bucket, data });
      return { data, cacheable: true };
    } catch {
      return { data: null, cacheable: false };
    }
  };
};

export type ReviewAggregate = { ratingValue: number; reviewCount: number };

export const aggregateOf = (
  page: Pick<PublicReviewPage, "count" | "average"> | null,
): ReviewAggregate | null => {
  if (!page || page.average === null) return null;
  if (page.count < REVIEW_MIN_COUNT_FOR_AVERAGE) return null;
  return { ratingValue: page.average, reviewCount: page.count };
};

export const createReviewAggregateReader = (deps: Pick<ReviewListDeps, "rpc" | "now">) => {
  const memory = createMemory();
  return async (productId: string): Promise<ReviewAggregate | null> => {
    const bucket = reviewBucket(deps.now());
    const key = `${productId}:1`;
    const hit = memory.get(key, bucket);
    if (hit) return aggregateOf(hit);
    try {
      const data = await fetchPage(deps.rpc, productId, 1);
      if (!data) return null;
      memory.set(key, { bucket, data });
      return aggregateOf(data);
    } catch {
      return null;
    }
  };
};

export const reviewAuthorName = (displayName: string | null, anonymous: string): string => {
  const trimmed = displayName?.trim();
  return trimmed ? trimmed : anonymous;
};

export const formatReviewDate = (iso: string, locale: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
};

export const hasMoreReviews = (loaded: number, count: number): boolean => loaded < count;
