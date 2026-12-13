import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { RENDER_COUNTRY_HEADER } from "@/lib/shared/analytics/render-constants";
import { runInBackground } from "@/lib/shared/jobs/background.server";
import { denied, type Result } from "@/lib/shared/server-utils";
import { readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { accountRequired } from "@/lib/site/shop/cart-claim";
import {
  claimForSession,
  toClaimResult,
  type CartClaimResult,
} from "@/lib/site/shop/cart-claim.server";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { clearCartToken, isSameOrigin, readCartToken } from "@/lib/site/shop/cart-cookie";
import {
  cartAddSchema,
  cartClaimSchema,
  cartRemoveSchema,
  cartSetCurrencySchema,
  cartSetQuantitySchema,
} from "@/lib/site/shop/cart-types";
import { allowed } from "@/lib/site/shop/rate-limit";
import {
  countAccountGateDone,
  countAddToBag,
  countAddToBagCountry,
} from "@/lib/site/shop/analytics.server";
import {
  addMutation,
  callCart,
  hashOf,
  ipHashOf,
  MINUTE,
  mutate,
  READ_PER_IP,
  toPublic,
  tooMany,
  type CartResult,
} from "@/lib/site/shop/cart-core.server";

const CLAIM_PER_IP = 30;
const CLAIM_PER_SESSION = 10;

const requestOrNull = (): Request | null => {
  try {
    return getRequest();
  } catch {
    return null;
  }
};

export const getCart = createServerFn({ method: "GET" }).handler(async (): Promise<CartResult> => {
  const token = readCartToken();
  if (!token) return { ok: true, cart: null };
  const ipHash = await ipHashOf();
  if (!ipHash) return denied;
  if (!(await allowed(`cart:read:${ipHash}`, READ_PER_IP, MINUTE))) return toPublic(tooMany);
  const result = await callCart(ServiceRpc.ShopCartGet, { p_token_hash: await hashOf(token) });
  if (result.ok) return result;
  if (result.missing) {
    clearCartToken();
    return { ok: true, cart: null };
  }
  return toPublic(result);
});

export const addToCart = createServerFn({ method: "POST" })
  .validator(cartAddSchema)
  .handler(async ({ data }) => {
    const result = await mutate(
      addMutation(data.marketId, data.variantId, data.quantity, data.currency ?? null),
    );
    const request = requestOrNull();
    const rawCountry = request?.headers.get(RENDER_COUNTRY_HEADER) ?? null;
    runInBackground(
      () =>
        Promise.all([
          countAddToBag(data.marketId, data.variantId, result),
          countAddToBagCountry(rawCountry, result),
        ]),
      request,
    );
    return result;
  });

export const setCartQuantity = createServerFn({ method: "POST" })
  .validator(cartSetQuantitySchema)
  .handler(({ data }) =>
    mutate({
      name: ServiceRpc.ShopCartSetQuantity,
      args: { p_variant: data.variantId, p_quantity: data.quantity },
    }),
  );

export const setCartCurrency = createServerFn({ method: "POST" })
  .validator(cartSetCurrencySchema)
  .handler(({ data }) =>
    mutate({ name: ServiceRpc.ShopCartSetCurrency, args: { p_currency: data.currency } }),
  );

export const removeCartItem = createServerFn({ method: "POST" })
  .validator(cartRemoveSchema)
  .handler(({ data }) =>
    mutate({ name: ServiceRpc.ShopCartRemove, args: { p_variant: data.variantId } }),
  );

export const discardCart = createServerFn({ method: "POST" }).handler(async (): Promise<Result> => {
  if (!isSameOrigin()) return denied;
  clearCartToken();
  return { ok: true };
});

export const clearCart = createServerFn({ method: "POST" }).handler(() =>
  mutate({ name: ServiceRpc.ShopCartClear, args: {} }),
);

export const claimCart = createServerFn({ method: "POST" })
  .validator(cartClaimSchema)
  .handler(async ({ data }): Promise<CartClaimResult> => {
    if (!isSameOrigin()) return denied;
    const sessionToken = readAccountToken();
    if (!sessionToken) return accountRequired;
    const ipHash = await ipHashOf();
    if (!ipHash) return denied;
    const sessionHash = await hashOf(sessionToken);
    if (
      !(await allowed(`cart:claim:ip:${ipHash}`, CLAIM_PER_IP, MINUTE)) ||
      !(await allowed(`cart:claim:ses:${sessionHash}`, CLAIM_PER_SESSION, MINUTE))
    ) {
      return { ok: false, code: tooMany.code, message: tooMany.message };
    }
    const cartToken = data.viaGate ? readCartToken() : null;
    const { outcome } = await claimForSession(sessionToken);
    if (data.viaGate && cartToken && outcome.ok && outcome.cart) {
      const marketId = outcome.cart.marketId;
      runInBackground(
        async () => countAccountGateDone(await hashOf(cartToken), marketId, { allow: allowed }),
        requestOrNull(),
      );
    }
    return toClaimResult(outcome);
  });
