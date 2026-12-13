import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runReorderAccountOrder,
  type AccountReorderDeps,
} from "@/lib/site/shop/account/account-reorder";
import {
  ACCOUNT_REORDER_ERROR_MESSAGE,
  ReorderFailureKind,
  reorderAccountOrderSchema,
  type AccountReorderOutcome,
} from "@/lib/site/shop/account/account-reorder-types";
import { getShopMarkets } from "@/lib/site/shop/catalog.functions";
import { createCartLineAdder } from "@/lib/site/shop/cart-core.server";
import { getCart } from "@/lib/site/shop/cart.functions";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { defaultOpenMarket } from "@/lib/site/shop/open-market";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account";

const buildDeps = (): AccountReorderDeps => {
  const add = createCartLineAdder();
  return {
    rpc: (name, args) => serviceRpc(name, args),
    allowed,
    tokenHash: async (token) => byteaOf(await sha256Hex(token)),
    fail: (reason) => logError(LOG_TAG, reason),
    cartMarket: async () => {
      const result = await getCart();
      if (!result.ok) throw new Error(result.message);
      return result.cart ? result.cart.marketId : null;
    },
    defaultMarket: async () => {
      const result = await getShopMarkets();
      return result.ok ? (defaultOpenMarket(result.markets)?.id ?? null) : null;
    },
    isOpenMarket: async (marketId) => {
      const result = await getShopMarkets();
      return result.ok && result.markets.some((market) => market.id === marketId);
    },
    addLine: async (marketId, variantId, quantity) => {
      const result = await add(marketId, variantId, quantity);
      return result.ok ? { ok: true } : { ok: false, message: result.message };
    },
  };
};

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

export const reorderAccountOrder = createServerFn({ method: "POST" })
  .validator(reorderAccountOrderSchema)
  .handler(async ({ data }): Promise<AccountReorderOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) {
      return { ok: false, kind: ReorderFailureKind.Failed, message: ACCOUNT_REORDER_ERROR_MESSAGE };
    }
    return runReorderAccountOrder(buildDeps(), ipHash, readAccountToken(), data);
  });
