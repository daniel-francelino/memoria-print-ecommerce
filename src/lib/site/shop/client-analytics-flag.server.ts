import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";

export const CLIENT_FLAG_TTL_MS = 30_000;
export const CLIENT_FLAG_FAILURE_TTL_MS = 5_000;
const FLAG_RPC = "shop_client_analytics_enabled";

type FlagCache = { at: number; ttl: number; value: boolean };

export type FlagReader = () => Promise<{ data: unknown; error: unknown }>;

export const createClientAnalyticsFlag = (
  read: FlagReader,
  now: () => number = Date.now,
): (() => Promise<boolean>) => {
  let cache: FlagCache | null = null;
  return async () => {
    if (cache && now() - cache.at < cache.ttl) return cache.value;
    try {
      const { data, error } = await read();
      cache = error
        ? { at: now(), ttl: CLIENT_FLAG_FAILURE_TTL_MS, value: false }
        : { at: now(), ttl: CLIENT_FLAG_TTL_MS, value: data === true };
    } catch {
      cache = { at: now(), ttl: CLIENT_FLAG_FAILURE_TTL_MS, value: false };
    }
    return cache.value;
  };
};

export const loadClientAnalyticsFlag = createClientAnalyticsFlag(async () =>
  getSupabaseAnonClient().rpc(FLAG_RPC),
);
