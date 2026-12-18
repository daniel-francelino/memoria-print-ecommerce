import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { readCached } from "@/lib/site/public/published-read";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runCheckoutStatus,
  runGetUnpaidOrder,
  runListUnpaidOrders,
  type UnpaidOrdersDeps,
} from "@/lib/site/shop/account/unpaid-orders";
import { ACCOUNT_ORDERS_ERROR_MESSAGE } from "@/lib/site/shop/account/account-orders-types";
import {
  checkoutStatusInputSchema,
  getUnpaidOrderSchema,
  listUnpaidOrdersSchema,
  type CheckoutStatusOutcome,
  type UnpaidOrderOutcome,
  type UnpaidOrdersOutcome,
} from "@/lib/site/shop/account/unpaid-orders-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account";

const buildDeps = (): UnpaidOrdersDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  fail: (reason) => logError(LOG_TAG, reason),
  site: async () => {
    const read = await readCached();
    return read.kind === "ok" ? read.site : null;
  },
});

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

export const listUnpaidOrders = createServerFn({ method: "POST" })
  .validator(listUnpaidOrdersSchema)
  .handler(async ({ data }): Promise<UnpaidOrdersOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_ORDERS_ERROR_MESSAGE };
    return runListUnpaidOrders(buildDeps(), ipHash, readAccountToken(), data);
  });

export const getUnpaidOrder = createServerFn({ method: "POST" })
  .validator(getUnpaidOrderSchema)
  .handler(async ({ data }): Promise<UnpaidOrderOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, notFound: false, message: ACCOUNT_ORDERS_ERROR_MESSAGE };
    return runGetUnpaidOrder(buildDeps(), ipHash, readAccountToken(), data);
  });

export const getCheckoutStatus = createServerFn({ method: "POST" })
  .validator(checkoutStatusInputSchema)
  .handler(async ({ data }): Promise<CheckoutStatusOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false };
    return runCheckoutStatus(buildDeps(), ipHash, readAccountToken(), data);
  });
