import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { markNoStore, readAccountToken } from "@/lib/site/shop/account/account-cookie";
import {
  runCreateAccountAddress,
  runDeleteAccountAddress,
  runListAccountAddresses,
  runSetDefaultAccountAddress,
  runUpdateAccountAddress,
  type AccountAddressesDeps,
} from "@/lib/site/shop/account/account-addresses";
import {
  ACCOUNT_ADDRESSES_ERROR_MESSAGE,
  ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE,
  AccountAddressFailureKind,
  accountAddressInputSchema,
  deleteAccountAddressSchema,
  setDefaultAccountAddressSchema,
  updateAccountAddressSchema,
  type AccountAddressDeleteOutcome,
  type AccountAddressSaveOutcome,
  type AccountAddressSetDefaultOutcome,
  type AccountAddressesOutcome,
} from "@/lib/site/shop/account/account-addresses-types";
import { byteaOf, clientIp, isSameOrigin, sha256Hex } from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

const LOG_TAG = "account";

const buildDeps = (): AccountAddressesDeps => ({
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

const saveRefused = (): AccountAddressSaveOutcome => ({
  ok: false,
  kind: AccountAddressFailureKind.Generic,
  message: ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE,
});

export const listAccountAddresses = createServerFn({ method: "POST" }).handler(
  async (): Promise<AccountAddressesOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_ADDRESSES_ERROR_MESSAGE };
    return runListAccountAddresses(buildDeps(), ipHash, readAccountToken());
  },
);

export const createAccountAddress = createServerFn({ method: "POST" })
  .validator(accountAddressInputSchema)
  .handler(async ({ data }): Promise<AccountAddressSaveOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return saveRefused();
    return runCreateAccountAddress(buildDeps(), ipHash, readAccountToken(), data);
  });

export const updateAccountAddress = createServerFn({ method: "POST" })
  .validator(updateAccountAddressSchema)
  .handler(async ({ data }): Promise<AccountAddressSaveOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return saveRefused();
    return runUpdateAccountAddress(buildDeps(), ipHash, readAccountToken(), data);
  });

export const deleteAccountAddress = createServerFn({ method: "POST" })
  .validator(deleteAccountAddressSchema)
  .handler(async ({ data }): Promise<AccountAddressDeleteOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE };
    return runDeleteAccountAddress(buildDeps(), ipHash, readAccountToken(), data);
  });

export const setDefaultAccountAddress = createServerFn({ method: "POST" })
  .validator(setDefaultAccountAddressSchema)
  .handler(async ({ data }): Promise<AccountAddressSetDefaultOutcome> => {
    markNoStore();
    const ipHash = await ipHashOf();
    if (!ipHash) return { ok: false, message: ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE };
    return runSetDefaultAccountAddress(buildDeps(), ipHash, readAccountToken(), data);
  });
