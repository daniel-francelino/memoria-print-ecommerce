import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import type { PublishedSite } from "@/lib/shared/content/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";
import {
  ACCOUNT_FAVORITES_ERROR_MESSAGE,
  ACCOUNT_FAVORITES_GONE_MESSAGE,
  ACCOUNT_FAVORITES_LIMIT_MESSAGE,
  ACCOUNT_FAVORITES_SET_ERROR_MESSAGE,
  AccountFavoritesFailure,
  AccountFavoritesStatus,
  favoriteIdsAnswerSchema,
  favoriteListAnswerSchema,
  favoriteSetAnswerSchema,
  type AccountFavoriteIdsOutcome,
  type AccountFavoriteSetOutcome,
  type AccountFavoritesOutcome,
  type FavoriteItem,
  type ListAccountFavorites,
  type SetAccountFavorite,
} from "@/lib/site/shop/account/account-favorites-types";
import { imageOf } from "@/lib/site/shop/showcase-join";

const SLUG_LOCALES: readonly string[] = SUPPORTED_LANGUAGES;
const HOUR = "1 hour";
const SCOPE_READ = "acct-fav";
const SCOPE_WRITE = "acct-fav-set";
const READ_PER_IP = 240;
const WRITE_PER_IP = 120;

export type AccountFavoritesDeps = AccountOrdersDeps;

const setFailure = (): AccountFavoriteSetOutcome => ({
  ok: false,
  limit: false,
  message: ACCOUNT_FAVORITES_SET_ERROR_MESSAGE,
});

const idsFailure = (): AccountFavoriteIdsOutcome => ({
  ok: false,
  message: ACCOUNT_FAVORITES_ERROR_MESSAGE,
});

const listFailure = (): AccountFavoritesOutcome => ({
  ok: false,
  message: ACCOUNT_FAVORITES_ERROR_MESSAGE,
});

const withinLimit = async (
  deps: AccountFavoritesDeps,
  scope: string,
  perIp: number,
  ipHash: string,
) => {
  if (await deps.allowed(`${scope}:ip:${ipHash}`, perIp, HOUR)) return true;
  deps.fail(AccountFavoritesFailure.RateLimited);
  return false;
};

export const runSetAccountFavorite = async (
  deps: AccountFavoritesDeps,
  ipHash: string,
  token: string | null,
  input: SetAccountFavorite,
): Promise<AccountFavoriteSetOutcome> => {
  if (!token) return setFailure();
  if (!(await withinLimit(deps, SCOPE_WRITE, WRITE_PER_IP, ipHash))) return setFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerFavoritesSet, {
      p_token_hash: await deps.tokenHash(token),
      p_product: input.productId,
      p_on: input.on,
    });
    const parsed = favoriteSetAnswerSchema.safeParse(raw);
    if (!parsed.success) return setFailure();
    if (parsed.data.status === AccountFavoritesStatus.Ok) return { ok: true };
    if (parsed.data.status === AccountFavoritesStatus.Limit) {
      return { ok: false, limit: true, message: ACCOUNT_FAVORITES_LIMIT_MESSAGE };
    }
    if (parsed.data.status === AccountFavoritesStatus.NotFound) {
      return { ok: false, limit: false, message: ACCOUNT_FAVORITES_GONE_MESSAGE };
    }
    return setFailure();
  } catch {
    deps.fail(AccountFavoritesFailure.SetFailed);
    return setFailure();
  }
};

export const runListAccountFavoriteIds = async (
  deps: AccountFavoritesDeps,
  ipHash: string,
  token: string | null,
): Promise<AccountFavoriteIdsOutcome> => {
  if (!token) return idsFailure();
  if (!(await withinLimit(deps, SCOPE_READ, READ_PER_IP, ipHash))) return idsFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerFavoritesIds, {
      p_token_hash: await deps.tokenHash(token),
    });
    const parsed = favoriteIdsAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountFavoritesStatus.Ok) return idsFailure();
    return { ok: true, ids: parsed.data.ids };
  } catch {
    deps.fail(AccountFavoritesFailure.IdsFailed);
    return idsFailure();
  }
};

export const runListAccountFavorites = async (
  deps: AccountFavoritesDeps,
  ipHash: string,
  token: string | null,
  input: ListAccountFavorites,
): Promise<AccountFavoritesOutcome> => {
  if (!token) return listFailure();
  if (!(await withinLimit(deps, SCOPE_READ, READ_PER_IP, ipHash))) return listFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerFavoritesList, {
      p_token_hash: await deps.tokenHash(token),
      p_market: input.marketId,
    });
    const parsed = favoriteListAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountFavoritesStatus.Ok) return listFailure();
    return {
      ok: true,
      currency: parsed.data.currency,
      items: parsed.data.items.map((row) => ({ ...row, image: null, slugs: {} })),
    };
  } catch {
    deps.fail(AccountFavoritesFailure.ListFailed);
    return listFailure();
  }
};

export type FavoriteSlugRow = { product_id: string; locale: string; slug: string };

export const withFavoriteSlugs = (
  items: FavoriteItem[],
  rows: readonly FavoriteSlugRow[],
): FavoriteItem[] => {
  const byProduct = new Map<string, FavoriteItem["slugs"]>();
  for (const row of rows) {
    if (!SLUG_LOCALES.some((locale) => locale === row.locale)) continue;
    byProduct.set(row.product_id, { ...byProduct.get(row.product_id), [row.locale]: row.slug });
  }
  return items.map((item) => ({
    ...item,
    slugs: item.available ? (byProduct.get(item.productId) ?? {}) : {},
  }));
};

export const withFavoriteImages = (
  items: FavoriteItem[],
  site: PublishedSite | null,
): FavoriteItem[] => {
  if (!site) return items;
  const products = new Map(site.showcase.products.map((product) => [product.id, product]));
  return items.map((item) => {
    const product = item.available ? products.get(item.productId) : undefined;
    return { ...item, image: product ? imageOf(site, product) : null };
  });
};
