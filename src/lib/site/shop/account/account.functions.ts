import { createServerFn } from "@tanstack/react-start";
import { logError } from "@/lib/shared/logger";
import {
  clearAccountToken,
  markNoStore,
  readAccountToken,
  writeAccountToken,
} from "@/lib/site/shop/account/account-cookie";
import {
  runPasswordSignIn,
  runRemoveCredential,
  runRequestStepUp,
  runSetPassword,
  runVerifyStepUp,
} from "@/lib/site/shop/account/account-credentials";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_PASSWORD_INVALID_MESSAGE,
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
  runAccountCodeRequest,
  runAccountCodeVerify,
  runAccountSession,
  runAccountSignOut,
} from "@/lib/site/shop/account/account";
import {
  buildDeps,
  callerOf,
  finishRotation,
  refused,
} from "@/lib/site/shop/account/account-server.server";
import { clearCartToken, isSameOrigin } from "@/lib/site/shop/cart-cookie";
import { claimAfterSignIn } from "@/lib/site/shop/cart-claim.server";

const LOG_TAG = "account";
const COOKIE_NOT_WRITTEN = "account_cookie_not_written";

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
    await claimAfterSignIn(result.token);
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
    clearCartToken();
    return result;
  },
);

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
    await claimAfterSignIn(result.token);
    return { ok: true };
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
