import { createServerFn } from "@tanstack/react-start";
import { readCached } from "@/lib/site/public/published-read";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runGetAccountOrder,
  runListAccountOrders,
  runUpdateAccountCurrency,
  runUpdateAccountPreferences,
  type AccountOrdersDeps,
} from "@/lib/site/shop/account/account-orders";
import {
  ACCOUNT_ORDERS_ERROR_MESSAGE,
  ACCOUNT_PREFERENCES_ERROR_MESSAGE,
  getAccountOrderSchema,
  listAccountOrdersSchema,
  updateAccountCurrencySchema,
  updateAccountPreferencesSchema,
  type AccountCurrencyOutcome,
  type AccountOrderOutcome,
  type AccountOrdersOutcome,
  type AccountPreferencesOutcome,
} from "@/lib/site/shop/account/account-orders-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account";

const buildDeps = (): AccountOrdersDeps => ({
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

export const listAccountOrders = createServerFn({ method: "POST" })
  .validator(listAccountOrdersSchema)
  .handler(async ({ data }): Promise<AccountOrdersOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_ORDERS_ERROR_MESSAGE };
    return runListAccountOrders(buildDeps(), ipHash, readAccountToken(), data);
  });

export const getAccountOrder = createServerFn({ method: "POST" })
  .validator(getAccountOrderSchema)
  .handler(async ({ data }): Promise<AccountOrderOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, notFound: false, message: ACCOUNT_ORDERS_ERROR_MESSAGE };
    return runGetAccountOrder(buildDeps(), ipHash, readAccountToken(), data);
  });

export const updateAccountPreferences = createServerFn({ method: "POST" })
  .validator(updateAccountPreferencesSchema)
  .handler(async ({ data }): Promise<AccountPreferencesOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, conflict: false, message: ACCOUNT_PREFERENCES_ERROR_MESSAGE };
    return runUpdateAccountPreferences(buildDeps(), ipHash, readAccountToken(), data);
  });

export const updateAccountCurrency = createServerFn({ method: "POST" })
  .validator(updateAccountCurrencySchema)
  .handler(async ({ data }): Promise<AccountCurrencyOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false };
    return runUpdateAccountCurrency(buildDeps(), ipHash, readAccountToken(), data);
  });
