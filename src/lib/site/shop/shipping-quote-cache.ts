import type { PodQuote } from "@/lib/shared/pod/types";

export type ShippingQuoteCache = {
  load: (key: string, fetch: () => Promise<PodQuote[]>) => Promise<PodQuote[]>;
};

type CacheEntry = { promise: Promise<PodQuote[]>; expiresAt: number };

export type ShippingQuoteCacheOptions = {
  ttlMs: number;
  maxEntries: number;
  now?: () => number;
};

export const createShippingQuoteCache = (
  options: ShippingQuoteCacheOptions,
): ShippingQuoteCache => {
  const now = options.now ?? (() => Date.now());
  const entries = new Map<string, CacheEntry>();

  const prune = () => {
    const current = now();
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= current) entries.delete(key);
    }
    for (const key of entries.keys()) {
      if (entries.size < options.maxEntries) break;
      entries.delete(key);
    }
  };

  const load = (key: string, fetch: () => Promise<PodQuote[]>) => {
    const existing = entries.get(key);
    if (existing && existing.expiresAt > now()) return existing.promise;
    entries.delete(key);
    prune();
    const entry: CacheEntry = {
      promise: Promise.resolve().then(fetch),
      expiresAt: Number.POSITIVE_INFINITY,
    };
    entries.set(key, entry);
    entry.promise.then(
      () => {
        entry.expiresAt = now() + options.ttlMs;
      },
      () => {
        if (entries.get(key) === entry) entries.delete(key);
      },
    );
    return entry.promise;
  };

  return { load };
};
