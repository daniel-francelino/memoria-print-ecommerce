import { createServerFn } from "@tanstack/react-start";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { clientIp } from "@/lib/site/shop/cart-cookie";
import {
  catalogPageSchema,
  catalogRequestSchema,
  productRequestSchema,
  publicMarketsSchema,
  shopProductSchema,
  type CatalogPage,
  type PublicMarket,
  type ShopProduct,
} from "@/lib/site/shop/catalog-types";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const UNAVAILABLE_MESSAGE = "Indisponível no momento. Tente novamente mais tarde.";
const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 200;

const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const MINUTE = "1 minute";
const CATALOG_READ_PER_IP = 120;
const UNKNOWN_IP_BUCKET = "unknown";

const cache = new Map<string, { at: number; value: unknown }>();

const tooMany = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE } as const;

const withinLimit = async (): Promise<boolean> => {
  const ip = clientIp();
  const ipHash = (ip ? await hashIp(ip) : null) ?? UNKNOWN_IP_BUCKET;
  return allowed(`catalog:read:${ipHash}`, CATALOG_READ_PER_IP, MINUTE);
};

const readThrough = async <R extends { ok: boolean }>(
  key: string,
  load: () => Promise<R>,
): Promise<R | typeof tooMany> => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as R;
  if (!(await withinLimit())) return tooMany;
  const value = await load();
  if (!value.ok) return value;
  if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(key, { at: Date.now(), value });
  return value;
};

export const getShopMarkets = createServerFn({ method: "GET" }).handler(
  (): Promise<Result<{ markets: PublicMarket[] }>> =>
    readThrough("markets", async () => {
      const { data, error } = await getSupabaseAnonClient().rpc("shop_markets_public");
      if (error) return fail(error, UNAVAILABLE_MESSAGE);
      const parsed = parseOutput(publicMarketsSchema, data, UNAVAILABLE_MESSAGE);
      return parsed.ok ? { ok: true, markets: parsed.value } : parsed;
    }),
);

export const getShopCatalog = createServerFn({ method: "GET" })
  .validator(catalogRequestSchema)
  .handler(({ data }): Promise<Result<{ catalog: CatalogPage }>> => {
    const search = data.search?.trim() || null;
    return readThrough(
      JSON.stringify(["catalog", data.marketId, search?.toLowerCase(), data.limit, data.offset]),
      async () => {
        const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_catalog", {
          p_market: data.marketId,
          p_search: search,
          p_limit: data.limit,
          p_offset: data.offset,
        });
        if (error) return fail(error, UNAVAILABLE_MESSAGE);
        const parsed = parseOutput(catalogPageSchema, raw, UNAVAILABLE_MESSAGE);
        return parsed.ok ? { ok: true, catalog: parsed.value } : parsed;
      },
    );
  });

export const getShopProduct = createServerFn({ method: "GET" })
  .validator(productRequestSchema)
  .handler(({ data }): Promise<Result<{ detail: ShopProduct }>> =>
    readThrough(JSON.stringify(["product", data.marketId, data.productId]), async () => {
      const { data: raw, error } = await getSupabaseAnonClient().rpc("shop_product", {
        p_market: data.marketId,
        p_product: data.productId,
      });
      if (error) return fail(error, UNAVAILABLE_MESSAGE);
      const parsed = parseOutput(shopProductSchema, raw, UNAVAILABLE_MESSAGE);
      return parsed.ok ? { ok: true, detail: parsed.value } : parsed;
    }),
  );
