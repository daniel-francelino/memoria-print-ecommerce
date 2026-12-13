import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  runListAccountFavoriteIds,
  runListAccountFavorites,
  runSetAccountFavorite,
  withFavoriteImages,
  withFavoriteSlugs,
  type AccountFavoritesDeps,
} from "@/lib/site/shop/account/account-favorites";
import {
  ACCOUNT_FAVORITES_GONE_MESSAGE,
  ACCOUNT_FAVORITES_LIMIT_MESSAGE,
  AccountFavoritesFailure,
  listAccountFavoritesSchema,
  setAccountFavoriteSchema,
  type FavoriteItem,
} from "@/lib/site/shop/account/account-favorites-types";
import {
  FavoriteBagStatus,
  addFavoritesToBag,
  favoriteBagVariant,
} from "@/lib/site/shop/account/account-favorites-bag";

const IP = "ab".repeat(32);
const PRODUCT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const VARIANT = "33333333-3333-4333-8333-333333333333";
const MARKET = "44444444-4444-4444-8444-444444444444";

const row = (productId: string, variantCount: number, variantId: string | null) => ({
  productId,
  available: true as const,
  name: "Print",
  fromPriceCents: 1990,
  variantCount,
  variantId,
});
const item = (productId: string, variantCount: number, variantId: string | null): FavoriteItem => ({
  ...row(productId, variantCount, variantId),
  image: null,
  slugs: {},
});

const goneRow = (productId: string) => ({ productId, available: false as const });
const goneItem = (productId: string): FavoriteItem => ({
  ...goneRow(productId),
  image: null,
  slugs: {},
});

const makeDeps = (answer: unknown, overrides: Partial<AccountFavoritesDeps> = {}) => {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  const deps: AccountFavoritesDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

describe("favorite input schemas", () => {
  it("accepts only a product uuid and a boolean", () => {
    expect(setAccountFavoriteSchema.safeParse({ productId: PRODUCT, on: true }).success).toBe(true);
    expect(setAccountFavoriteSchema.safeParse({ productId: "x", on: true }).success).toBe(false);
    expect(setAccountFavoriteSchema.safeParse({ productId: PRODUCT, on: "yes" }).success).toBe(
      false,
    );
    expect(listAccountFavoritesSchema.safeParse({ marketId: MARKET }).success).toBe(true);
    expect(listAccountFavoritesSchema.safeParse({}).success).toBe(false);
  });
});

describe("runSetAccountFavorite", () => {
  it("sends only the token hash, product and flag", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    const out = await runSetAccountFavorite(deps, IP, "tok", { productId: PRODUCT, on: true });
    expect(out).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerFavoritesSet, {
      p_token_hash: "\\xhash-tok",
      p_product: PRODUCT,
      p_on: true,
    });
  });

  it("fails closed without a token, without calling the database", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    const out = await runSetAccountFavorite(deps, IP, null, { productId: PRODUCT, on: true });
    expect(out.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reports the limit and the unavailable product distinctly", async () => {
    const limit = await runSetAccountFavorite(makeDeps({ status: "limit" }).deps, IP, "tok", {
      productId: PRODUCT,
      on: true,
    });
    expect(limit).toEqual({ ok: false, limit: true, message: ACCOUNT_FAVORITES_LIMIT_MESSAGE });
    const gone = await runSetAccountFavorite(makeDeps({ status: "not_found" }).deps, IP, "tok", {
      productId: PRODUCT,
      on: true,
    });
    expect(gone).toEqual({ ok: false, limit: false, message: ACCOUNT_FAVORITES_GONE_MESSAGE });
  });

  it("treats an expired session and a malformed answer as failure", async () => {
    for (const answer of [{ status: "none" }, { status: "invalid" }, { nope: 1 }, null]) {
      const out = await runSetAccountFavorite(makeDeps(answer).deps, IP, "tok", {
        productId: PRODUCT,
        on: false,
      });
      expect(out.ok).toBe(false);
    }
  });

  it("rate limits and logs a thrown database error", async () => {
    const limited = makeDeps({ status: "ok" }, { allowed: vi.fn(async () => false) });
    expect(
      (await runSetAccountFavorite(limited.deps, IP, "tok", { productId: PRODUCT, on: true })).ok,
    ).toBe(false);
    expect(limited.deps.fail).toHaveBeenCalledWith(AccountFavoritesFailure.RateLimited);
    expect(limited.rpc).not.toHaveBeenCalled();
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect(
      (await runSetAccountFavorite(broken.deps, IP, "tok", { productId: PRODUCT, on: true })).ok,
    ).toBe(false);
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountFavoritesFailure.SetFailed);
  });
});

describe("runListAccountFavoriteIds", () => {
  it("returns the ids and rejects a non-ok answer", async () => {
    const ok = await runListAccountFavoriteIds(
      makeDeps({ status: "ok", ids: [PRODUCT, OTHER] }).deps,
      IP,
      "tok",
    );
    expect(ok).toEqual({ ok: true, ids: [PRODUCT, OTHER] });
    const none = await runListAccountFavoriteIds(makeDeps({ status: "none" }).deps, IP, "tok");
    expect(none.ok).toBe(false);
    const noToken = await runListAccountFavoriteIds(
      makeDeps({ status: "ok", ids: [] }).deps,
      IP,
      null,
    );
    expect(noToken.ok).toBe(false);
  });
});

describe("runListAccountFavorites", () => {
  it("passes the market and returns rows with an empty image", async () => {
    const { deps, rpc } = makeDeps({
      status: "ok",
      currency: "EUR",
      items: [row(PRODUCT, 1, VARIANT)],
    });
    const out = await runListAccountFavorites(deps, IP, "tok", { marketId: MARKET });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerFavoritesList, {
      p_token_hash: "\\xhash-tok",
      p_market: MARKET,
    });
    expect(out).toEqual({ ok: true, currency: "EUR", items: [item(PRODUCT, 1, VARIANT)] });
  });

  it("rejects rows carrying unexpected fields", async () => {
    const { deps } = makeDeps({
      status: "ok",
      currency: "EUR",
      items: [{ ...row(PRODUCT, 1, VARIANT), accountId: "leak" }],
    });
    expect((await runListAccountFavorites(deps, IP, "tok", { marketId: MARKET })).ok).toBe(false);
  });
});

describe("withFavoriteImages", () => {
  it("keeps the items when there is no published site", () => {
    const items = [item(PRODUCT, 1, VARIANT)];
    expect(withFavoriteImages(items, null)).toBe(items);
  });
});

describe("withFavoriteSlugs", () => {
  it("attaches the locale slugs of each product and ignores unknown locales", () => {
    const out = withFavoriteSlugs(
      [item(PRODUCT, 1, VARIANT)],
      [
        { product_id: PRODUCT, locale: "pt", slug: "mar-azul" },
        { product_id: PRODUCT, locale: "en", slug: "blue-sea" },
        { product_id: PRODUCT, locale: "fr", slug: "mer" },
        { product_id: "other", locale: "pt", slug: "x" },
      ],
    );
    expect(out[0]?.slugs).toEqual({ pt: "mar-azul", en: "blue-sea" });
  });

  it("leaves slugs empty when the product has none", () => {
    expect(withFavoriteSlugs([item(PRODUCT, 1, VARIANT)], [])[0]?.slugs).toEqual({});
  });
});

describe("addFavoritesToBag", () => {
  it("only offers a variant for single-variant items", () => {
    expect(favoriteBagVariant(item(PRODUCT, 1, VARIANT))).toBe(VARIANT);
    expect(favoriteBagVariant(item(PRODUCT, 2, null))).toBeNull();
    expect(favoriteBagVariant(item(PRODUCT, 2, VARIANT))).toBeNull();
  });

  it("keeps going after a failure and reports each item", async () => {
    const add = vi.fn(async (variantId: string) => variantId !== OTHER);
    const results = await addFavoritesToBag(
      [
        item(PRODUCT, 1, VARIANT),
        item("55555555-5555-4555-8555-555555555555", 3, null),
        item(OTHER, 1, OTHER),
      ],
      add,
    );
    expect(results.map((r) => r.status)).toEqual([
      FavoriteBagStatus.Added,
      FavoriteBagStatus.ChooseOptions,
      FavoriteBagStatus.Failed,
    ]);
    expect(add).toHaveBeenCalledTimes(2);
  });

  it("turns a thrown add into a failed item", async () => {
    const results = await addFavoritesToBag([item(PRODUCT, 1, VARIANT)], async () => {
      throw new Error("net");
    });
    expect(results[0]?.status).toBe(FavoriteBagStatus.Failed);
  });
});

describe("unavailable favorites", () => {
  it("keeps an unavailable row with only its id and flag", async () => {
    const { deps } = makeDeps({
      status: "ok",
      currency: "EUR",
      items: [goneRow(OTHER), row(PRODUCT, 1, VARIANT)],
    });
    const out = await runListAccountFavorites(deps, IP, "tok", { marketId: MARKET });
    expect(out).toEqual({
      ok: true,
      currency: "EUR",
      items: [goneItem(OTHER), item(PRODUCT, 1, VARIANT)],
    });
  });

  it("accepts a list with only unavailable rows and a null currency", async () => {
    const { deps } = makeDeps({ status: "ok", currency: null, items: [goneRow(OTHER)] });
    const out = await runListAccountFavorites(deps, IP, "tok", { marketId: MARKET });
    expect(out).toEqual({ ok: true, currency: null, items: [goneItem(OTHER)] });
  });

  it("rejects an unavailable row that carries product data", async () => {
    const { deps } = makeDeps({
      status: "ok",
      currency: null,
      items: [{ ...goneRow(OTHER), name: "Secret draft" }],
    });
    const out = await runListAccountFavorites(deps, IP, "tok", { marketId: MARKET });
    expect(out.ok).toBe(false);
  });

  it("never exposes an image or slugs for an unavailable item", () => {
    expect(
      withFavoriteSlugs([goneItem(OTHER)], [{ product_id: OTHER, locale: "pt", slug: "x" }])[0]
        ?.slugs,
    ).toEqual({});
    expect(withFavoriteImages([goneItem(OTHER)], null)[0]?.image).toBeNull();
  });

  it("has no bag variant and is skipped when adding to the bag", async () => {
    expect(favoriteBagVariant(goneItem(OTHER))).toBeNull();
    const add = vi.fn(async () => true);
    const results = await addFavoritesToBag([goneItem(OTHER), item(PRODUCT, 1, VARIANT)], add);
    expect(results).toEqual([{ productId: PRODUCT, status: FavoriteBagStatus.Added }]);
    expect(add).toHaveBeenCalledTimes(1);
  });
});
