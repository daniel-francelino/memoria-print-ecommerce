import { createServerFn } from "@tanstack/react-start";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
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

const UNAVAILABLE_MESSAGE = "Indisponível no momento. Tente novamente mais tarde.";
const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 200;

const cache = new Map<string, { at: number; value: unknown }>();

const readThrough = async <R extends { ok: boolean }>(
  key: string,
  load: () => Promise<R>,
): Promise<R> => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as R;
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
