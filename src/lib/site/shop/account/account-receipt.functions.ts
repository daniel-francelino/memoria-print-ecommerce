import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { resolveStripeSecretKey } from "@/lib/shared/payments/stripe/environment";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import { runGetAccountReceipt } from "@/lib/site/shop/account/account-receipt";
import {
  getAccountReceiptSchema,
  type AccountReceiptOutcome,
} from "@/lib/site/shop/account/account-receipt-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account_receipt";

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

export const getAccountReceiptUrl = createServerFn({ method: "POST" })
  .validator(getAccountReceiptSchema)
  .handler(async ({ data }): Promise<AccountReceiptOutcome> => {
    markNoStore();
    if (!isSameOrigin()) return { ok: false };
    const ip = clientIp();
    if (!ip) return { ok: false };
    const ipHash = await hashIp(ip);
    if (!ipHash) return { ok: false };
    return runGetAccountReceipt(
      {
        rpc: (name, args) => serviceRpc(name, args),
        allowed,
        tokenHash: async (token) => byteaOf(await sha256Hex(token)),
        fail: (reason) => logError(LOG_TAG, reason),
        gateway: gatewayOrNull,
      },
      ipHash,
      readAccountToken(),
      data,
    );
  });
