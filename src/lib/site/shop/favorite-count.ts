import { z } from "zod";
import { ServiceRpc, type ServiceRpcName } from "@/lib/shared/supabase/service.server";

export const FAVORITE_COUNT_CACHE_SECONDS = 3600;
export const FAVORITE_COUNT_RATE_LIMIT = 60;
export const FAVORITE_COUNT_RATE_WINDOW = "1 minute";
export const FAVORITE_COUNT_RATE_SCOPE = "fav-count";
export const FAVORITE_COUNT_MEMORY_LIMIT = 500;
export const FAVORITE_COUNT_FAILED_CACHE_CONTROL = "private, no-store";

export const favoriteCountInputSchema = z.strictObject({ productId: z.string().uuid() });

const answerSchema = z.number().int().nonnegative().nullable();

export type FavoriteCountDeps = {
  rpc: (name: ServiceRpcName, args: Record<string, unknown>) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  now: () => number;
};

export type FavoriteCountOutcome = { count: number | null; cacheable: boolean };

type Entry = { bucket: number; count: number | null };

export const hourBucket = (nowMs: number): number =>
  Math.floor(nowMs / 1000 / FAVORITE_COUNT_CACHE_SECONDS);

export const secondsToNextHour = (nowMs: number): number => {
  const elapsed = Math.floor(nowMs / 1000) % FAVORITE_COUNT_CACHE_SECONDS;
  return FAVORITE_COUNT_CACHE_SECONDS - elapsed;
};

export const favoriteCountCacheControl = (nowMs: number): string => {
  const seconds = secondsToNextHour(nowMs);
  return `public, max-age=${seconds}, s-maxage=${seconds}`;
};

export const createFavoriteCountRunner = (deps: FavoriteCountDeps) => {
  const memory = new Map<string, Entry>();

  const remember = (productId: string, entry: Entry) => {
    memory.delete(productId);
    const oldest = memory.size >= FAVORITE_COUNT_MEMORY_LIMIT ? memory.keys().next() : null;
    if (oldest && !oldest.done) memory.delete(oldest.value);
    memory.set(productId, entry);
  };

  return async (productId: string, ipHash: string | null): Promise<FavoriteCountOutcome> => {
    const bucket = hourBucket(deps.now());
    const hit = memory.get(productId);
    if (hit && hit.bucket === bucket) return { count: hit.count, cacheable: true };
    if (!ipHash) return { count: null, cacheable: false };
    try {
      const permitted = await deps.allowed(
        `${FAVORITE_COUNT_RATE_SCOPE}:ip:${ipHash}`,
        FAVORITE_COUNT_RATE_LIMIT,
        FAVORITE_COUNT_RATE_WINDOW,
      );
      if (!permitted) return { count: null, cacheable: false };
      const parsed = answerSchema.safeParse(
        await deps.rpc(ServiceRpc.ShopProductFavoriteCount, { p_product: productId }),
      );
      if (!parsed.success) return { count: null, cacheable: false };
      remember(productId, { bucket, count: parsed.data });
      return { count: parsed.data, cacheable: true };
    } catch {
      return { count: null, cacheable: false };
    }
  };
};

export const favoriteCountLabel = (
  count: number | null | undefined,
  locale: string,
  template: (formatted: string) => string,
): string | null => {
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return null;
  return template(new Intl.NumberFormat(locale).format(count));
};
