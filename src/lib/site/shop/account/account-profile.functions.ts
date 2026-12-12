import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runSaveAccountProfile,
  type AccountProfileDeps,
} from "@/lib/site/shop/account/account-profile";
import {
  ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
  AccountProfileFailureKind,
  accountProfileInputSchema,
  type AccountProfileOutcome,
} from "@/lib/site/shop/account/account-profile-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account";

const buildDeps = (): AccountProfileDeps => ({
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

export const saveAccountProfile = createServerFn({ method: "POST" })
  .validator(accountProfileInputSchema)
  .handler(async ({ data }): Promise<AccountProfileOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) {
      return {
        ok: false,
        kind: AccountProfileFailureKind.Generic,
        message: ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
      };
    }
    return runSaveAccountProfile(buildDeps(), ipHash, readAccountToken(), data);
  });
