import { getRequestHeader } from "@tanstack/react-start/server";
import { logError } from "@/lib/shared/logger";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import { clearAccountToken, writeAccountToken } from "@/lib/site/shop/account/account-cookie";
import { passwordPreHash } from "@/lib/site/shop/account/account-password";
import {
  pepperProblemOf,
  type runSetPassword,
  type CredentialDeps,
} from "@/lib/site/shop/account/account-credentials";
import {
  ACCOUNT_GENERIC_MESSAGE,
  AccountActionReason,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";
import {
  ACCOUNT_SECRET_MIN_LENGTH,
  AccountFailure,
  codeHmacHex,
  generateCode,
  runAccountSignOut,
  uaLabelOf,
  type AccountCaller,
} from "@/lib/site/shop/account/account";
import {
  byteaOf,
  clientIp,
  clientIpv6Block,
  isSameOrigin,
  newCartToken,
  sha256Hex,
} from "@/lib/site/shop/cart-cookie";
import { hashIp } from "@/lib/site/shop/ip-hash";
import { allowed } from "@/lib/site/shop/rate-limit";

export const CUSTOMER_CODE_SECRET_ENV = "CUSTOMER_CODE_SECRET";
export const CUSTOMER_PASSWORD_PEPPER_ENV = "CUSTOMER_PASSWORD_PEPPER";
const LOG_TAG = "account";
const COUNTRY_HEADER = "cf-ipcountry";
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const USER_AGENT_HEADER = "user-agent";
export const secretOf = () => readProcessEnv(CUSTOMER_CODE_SECRET_ENV);

const pepperOf = () => readProcessEnv(CUSTOMER_PASSWORD_PEPPER_ENV);

export const buildDeps = (): CredentialDeps => ({
  pepperProblem: () => pepperProblemOf(pepperOf()),
  preHash: async (password) => {
    const pepper = pepperOf();
    return pepper && !pepperProblemOf(pepper) ? passwordPreHash(pepper, password) : null;
  },
  secretProblem: () => {
    const secret = secretOf();
    if (!secret) return AccountFailure.SecretMissing;
    return secret.length < ACCOUNT_SECRET_MIN_LENGTH ? AccountFailure.SecretTooShort : null;
  },
  rpc: (name, args) => serviceRpc(name, args),
  allowed,
  hmac: async (value) => (await hashIp(value)) ?? "",
  codeHash: async (email, purpose, code) => {
    const secret = secretOf();
    return secret && secret.length >= ACCOUNT_SECRET_MIN_LENGTH
      ? byteaOf(await codeHmacHex(secret, email, purpose, code))
      : null;
  },
  newCode: () => generateCode(),
  newToken: newCartToken,
  tokenHash: async (token) => byteaOf(await sha256Hex(token)),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  fail: (reason) => logError(LOG_TAG, reason),
});

export const callerOf = async (): Promise<AccountCaller | null> => {
  if (!isSameOrigin()) return null;
  return callerWithoutOriginCheck();
};

export const callerWithoutOriginCheck = async (): Promise<AccountCaller | null> => {
  const ip = clientIp();
  if (!ip) return null;
  const ipHash = await hashIp(ip);
  if (!ipHash) return null;
  const block = clientIpv6Block();
  const country = getRequestHeader(COUNTRY_HEADER)?.trim().toUpperCase() ?? null;
  return {
    ipHash,
    ipBlockHash: block ? await hashIp(block) : null,
    ipBytea: byteaOf(ipHash),
    uaLabel: uaLabelOf(getRequestHeader(USER_AGENT_HEADER)),
    country: country && COUNTRY_PATTERN.test(country) ? country : null,
  };
};

const ROTATION_FAILED = "account_cookie_not_rotated";

export const finishRotation = async (
  deps: CredentialDeps,
  result: Awaited<ReturnType<typeof runSetPassword>>,
): Promise<AccountActionOutcome> => {
  if (!result.ok) return result;
  if (writeAccountToken(result.token, result.expiresAt)) return { ok: true };
  logError(LOG_TAG, ROTATION_FAILED);
  await runAccountSignOut(deps, result.token);
  clearAccountToken();
  return { ok: false, reason: AccountActionReason.Generic, message: ACCOUNT_GENERIC_MESSAGE };
};

export const refused = (): AccountActionOutcome => ({
  ok: false,
  reason: AccountActionReason.Generic,
  message: ACCOUNT_GENERIC_MESSAGE,
});
