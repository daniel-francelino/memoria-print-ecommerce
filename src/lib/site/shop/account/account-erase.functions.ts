import { createServerFn } from "@tanstack/react-start";
import {
  clearAccountToken,
  markNoStore,
  readAccountToken,
} from "@/lib/site/shop/account/account-cookie";
import {
  eraseAccountSchema,
  erasureHmacHex,
  runEraseAccount,
  type EraseDeps,
} from "@/lib/site/shop/account/account-erase";
import { buildDeps, callerOf, secretOf } from "@/lib/site/shop/account/account-server.server";
import { ACCOUNT_SECRET_MIN_LENGTH } from "@/lib/site/shop/account/account";
import {
  ACCOUNT_GENERIC_MESSAGE,
  AccountActionReason,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";
import { byteaOf } from "@/lib/site/shop/cart-cookie";

const buildEraseDeps = (): EraseDeps => ({
  ...buildDeps(),
  erasureHmac: async (email) => {
    const secret = secretOf();
    return secret && secret.length >= ACCOUNT_SECRET_MIN_LENGTH
      ? byteaOf(await erasureHmacHex(secret, email))
      : null;
  },
});

export const eraseAccount = createServerFn({ method: "POST" })
  .validator(eraseAccountSchema)
  .handler(async ({ data }): Promise<AccountActionOutcome> => {
    markNoStore();
    const refused: AccountActionOutcome = {
      ok: false,
      reason: AccountActionReason.Generic,
      message: ACCOUNT_GENERIC_MESSAGE,
    };
    const caller = await callerOf();
    if (!caller) return refused;
    const result = await runEraseAccount(buildEraseDeps(), caller, readAccountToken(), data);
    if (result.cleared) clearAccountToken();
    if (result.ok) return { ok: true };
    return { ok: false, reason: result.reason, message: result.message };
  });
