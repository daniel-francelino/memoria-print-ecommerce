import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runListAccountFavoriteIds,
  runListAccountFavorites,
  runSetAccountFavorite,
  withFavoriteImages,
  withFavoriteSlugs,
  type AccountFavoritesDeps,
} from "@/lib/site/shop/account/account-favorites";
import {
  ACCOUNT_FAVORITES_ERROR_MESSAGE,
  ACCOUNT_FAVORITES_SET_ERROR_MESSAGE,
  listAccountFavoritesSchema,
  setAccountFavoriteSchema,
  type AccountFavoriteIdsOutcome,
  type AccountFavoriteSetOutcome,
  type AccountFavoritesOutcome,
} from "@/lib/site/shop/account/account-favorites-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";
import { readCached } from "@/lib/site/public/published-read";

const LOG_TAG = "account";

const buildDeps = (): AccountFavoritesDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  fail: (reason) => logError(LOG_TAG, reason),
});

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

export const setAccountFavorite = createServerFn({ method: "POST" })
  .validator(setAccountFavoriteSchema)
  .handler(async ({ data }): Promise<AccountFavoriteSetOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, limit: false, message: ACCOUNT_FAVORITES_SET_ERROR_MESSAGE };
    return runSetAccountFavorite(buildDeps(), ipHash, readAccountToken(), data);
  });

export const listAccountFavoriteIds = createServerFn({ method: "POST" }).handler(
  async (): Promise<AccountFavoriteIdsOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_FAVORITES_ERROR_MESSAGE };
    return runListAccountFavoriteIds(buildDeps(), ipHash, readAccountToken());
  },
);

export const listAccountFavorites = createServerFn({ method: "POST" })
  .validator(listAccountFavoritesSchema)
  .handler(async ({ data }): Promise<AccountFavoritesOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_FAVORITES_ERROR_MESSAGE };
    const result = await runListAccountFavorites(buildDeps(), ipHash, readAccountToken(), data);
    if (!result.ok) return result;
    const read = await readCached();
    const slugs = await getSupabaseAnonClient().rpc("shop_product_slugs", {
      p_market: data.marketId,
    });
    return {
      ...result,
      items: withFavoriteSlugs(
        withFavoriteImages(result.items, read.kind === "ok" ? read.site : null),
        slugs.error ? [] : (slugs.data ?? []),
      ),
    };
  });
