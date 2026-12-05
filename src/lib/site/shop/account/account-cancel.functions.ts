import { createServerFn } from "@tanstack/react-start";
import { resolveStripeSecretKey } from "@/lib/shared/payments/stripe/environment";
import { logError } from "@/lib/shared/logger";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runCancelAccountOrder,
  runGetAccountCancelState,
  type AccountCancelDeps,
} from "@/lib/site/shop/account/account-cancel";
import {
  AccountCancelKind,
  AccountCancelRefundState,
  cancelAccountOrderSchema,
  type AccountCancelOutcome,
  type AccountCancelStateOutcome,
} from "@/lib/site/shop/account/account-cancel-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account_cancel";

const NO_STATE: AccountCancelStateOutcome = {
  eligible: false,
  refundState: AccountCancelRefundState.None,
};

const gatewayOrNull = () => {
  try {
    return createStripeGateway({
      secretKey: resolveStripeSecretKey(readProcessEnv),
      keepOtherLivemode: true,
    });
  } catch {
    return null;
  }
};

const buildDeps = (): AccountCancelDeps => ({
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  fail: (reason) => logError(LOG_TAG, reason),
  gateway: gatewayOrNull,
  now: () => new Date(),
});

const ipHashOf = async (): Promise<string | null> => {
  if (!isSameOrigin()) return null;
  const ip = clientIp();
  return ip ? hashIp(ip) : null;
};

export const getAccountCancelState = createServerFn({ method: "POST" })
  .validator(cancelAccountOrderSchema)
  .handler(async ({ data }): Promise<AccountCancelStateOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return NO_STATE;
    return runGetAccountCancelState(buildDeps(), ipHash, readAccountToken(), data);
  });

export const cancelAccountOrder = createServerFn({ method: "POST" })
  .validator(cancelAccountOrderSchema)
  .handler(async ({ data }): Promise<AccountCancelOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { kind: AccountCancelKind.Failed };
    return runCancelAccountOrder(buildDeps(), ipHash, readAccountToken(), data);
  });
