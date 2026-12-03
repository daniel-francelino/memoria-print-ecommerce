import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { logError } from "@/lib/shared/logger";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";
import {
  clearAccountToken,
  markNoStore,
  readAccountToken,
  writeAccountToken,
} from "@/lib/site/shop/account/account-cookie";
import { passwordPreHash } from "@/lib/site/shop/account/account-password";
import {
  pepperProblemOf,
  runPasswordSignIn,
  runRemoveCredential,
  runRequestStepUp,
  runSetPassword,
  runVerifyStepUp,
  type CredentialDeps,
} from "@/lib/site/shop/account/account-credentials";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_PASSWORD_INVALID_MESSAGE,
  AccountActionReason,
  accountCodeRequestSchema,
  accountCodeVerifySchema,
  accountPasswordSignInSchema,
  removeCredentialSchema,
  requestStepUpSchema,
  setAccountPasswordSchema,
  verifyStepUpSchema,
  type AccountActionOutcome,
  type AccountCodeOutcome,
  type AccountSessionView,
  type AccountStepUpRequestOutcome,
  type AccountVerifyOutcome,
} from "@/lib/site/shop/account/account-types";
import {
  ACCOUNT_SECRET_MIN_LENGTH,
  AccountFailure,
  codeHmacHex,
  generateCode,
  runAccountCodeRequest,
  runAccountCodeVerify,
  runAccountSession,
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
const COOKIE_NOT_WRITTEN = "account_cookie_not_written";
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

export const requestAccountCode = createServerFn({ method: "POST" })
  .validator(accountCodeRequestSchema)
  .handler(async ({ data }): Promise<AccountCodeOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    return runAccountCodeRequest(buildDeps(), caller, data);
  });

export const verifyAccountCode = createServerFn({ method: "POST" })
  .validator(accountCodeVerifySchema)
  .handler(async ({ data }): Promise<AccountVerifyOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    const result = await runAccountCodeVerify(buildDeps(), caller, data, readAccountToken());
    if (!result.ok) return { ok: false, message: result.message };
    if (!writeAccountToken(result.token, result.expiresAt)) {
      logError(LOG_TAG, COOKIE_NOT_WRITTEN);
      return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    }
    return { ok: true, next: result.next };
  });

export const getAccountSession = createServerFn({ method: "POST" }).handler(
  async (): Promise<AccountSessionView> => {
    markNoStore();
    const { view, stale } = await runAccountSession(buildDeps(), readAccountToken());
    if (stale) clearAccountToken();
    return view;
  },
);

export const signOutAccount = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ ok: boolean }> => {
    markNoStore();
    if (!isSameOrigin()) return { ok: false };
    const result = await runAccountSignOut(buildDeps(), readAccountToken());
    clearAccountToken();
    return result;
  },
);

const ROTATION_FAILED = "account_cookie_not_rotated";

export const signInWithPassword = createServerFn({ method: "POST" })
  .validator(accountPasswordSignInSchema)
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; message: string }> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { ok: false, message: ACCOUNT_PASSWORD_INVALID_MESSAGE };
    const result = await runPasswordSignIn(buildDeps(), caller, data, readAccountToken());
    if (!result.ok) return { ok: false, message: result.message };
    if (!writeAccountToken(result.token, result.expiresAt)) {
      logError(LOG_TAG, COOKIE_NOT_WRITTEN);
      return { ok: false, message: ACCOUNT_PASSWORD_INVALID_MESSAGE };
    }
    return { ok: true };
  });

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

export const setAccountPassword = createServerFn({ method: "POST" })
  .validator(setAccountPasswordSchema)
  .handler(async ({ data }): Promise<AccountActionOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return refused();
    const deps = buildDeps();
    return finishRotation(deps, await runSetPassword(deps, caller, readAccountToken(), data));
  });

export const removeCredential = createServerFn({ method: "POST" })
  .validator(removeCredentialSchema)
  .handler(async ({ data }): Promise<AccountActionOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return refused();
    const deps = buildDeps();
    return finishRotation(deps, await runRemoveCredential(deps, caller, readAccountToken(), data));
  });

export const requestStepUp = createServerFn({ method: "POST" })
  .validator(requestStepUpSchema)
  .handler(async (): Promise<AccountStepUpRequestOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    return runRequestStepUp(buildDeps(), caller, readAccountToken());
  });

export const verifyStepUp = createServerFn({ method: "POST" })
  .validator(verifyStepUpSchema)
  .handler(async ({ data }): Promise<AccountActionOutcome> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return refused();
    return runVerifyStepUp(buildDeps(), caller, readAccountToken(), data);
  });
