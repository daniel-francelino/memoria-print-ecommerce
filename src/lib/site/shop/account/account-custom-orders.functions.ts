import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { runListAccountCustomOrders } from "@/lib/site/shop/account/account-custom-orders";
import {
  ACCOUNT_CUSTOM_ORDERS_ERROR_MESSAGE,
  type AccountCustomOrdersOutcome,
} from "@/lib/site/shop/account/account-custom-orders-types";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account";

const buildDeps = (): AccountOrdersDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  fail: (reason) => logError(LOG_TAG, reason),
});

export const listAccountCustomOrders = createServerFn({ method: "POST" }).handler(
  async (): Promise<AccountCustomOrdersOutcome> => {
    markNoStore();
    if (!isSameOrigin()) return { ok: false, message: ACCOUNT_CUSTOM_ORDERS_ERROR_MESSAGE };
    const ip = clientIp();
    const ipHash = ip ? await hashIp(ip) : null;
    if (!ipHash) return { ok: false, message: ACCOUNT_CUSTOM_ORDERS_ERROR_MESSAGE };
    return runListAccountCustomOrders(buildDeps(), ipHash, readAccountToken());
  },
);
