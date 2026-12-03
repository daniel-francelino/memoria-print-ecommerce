import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import { readProcessEnv } from "@/lib/shared/supabase/service.server";
import { ACCOUNT_SECRET_MIN_LENGTH } from "@/lib/site/shop/account/account";
import {
  clearAccountToken,
  markNoStore,
  readAccountToken,
  writeAccountToken,
} from "@/lib/site/shop/account/account-cookie";
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_DONE_PATH,
  GOOGLE_ERROR_PATH,
  GOOGLE_LINK_PATH,
  GOOGLE_SETTINGS_PATH,
  GoogleIntent,
  createGoogleProvider,
  runGoogleCallback,
  runGoogleLinkVerify,
  runGoogleStart,
  type GoogleConfig,
  type GoogleDeps,
} from "@/lib/site/shop/account/account-google";
import {
  clearOauthCookie,
  readOauthCookie,
  writeOauthCookie,
} from "@/lib/site/shop/account/account-google-cookie";
import {
  buildDeps,
  callerOf,
  callerWithoutOriginCheck,
  secretOf,
} from "@/lib/site/shop/account/account.functions";
import {
  ACCOUNT_GENERIC_MESSAGE,
  AccountActionReason,
} from "@/lib/site/shop/account/account-types";

export const GOOGLE_CLIENT_ID_ENV = "GOOGLE_OAUTH_CLIENT_ID";
export const GOOGLE_CLIENT_SECRET_ENV = "GOOGLE_OAUTH_CLIENT_SECRET";
const SITE_URL_ENV = "SITE_URL";
const LOG_TAG = "account";
const COOKIE_NOT_WRITTEN = "account_cookie_not_written";
const CODE_PATTERN = /^[0-9]{6}$/;
const IS_PROD = import.meta.env.PROD;
const REDIRECT_FOUND = 302;
const NO_STORE = "private, no-store";

const originOf = (): string | null => {
  const configured = readProcessEnv(SITE_URL_ENV);
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return null;
    }
  }
  return IS_PROD ? null : getRequestUrl().origin;
};

const configOf = (): GoogleConfig | null => {
  const clientId = readProcessEnv(GOOGLE_CLIENT_ID_ENV);
  const clientSecret = readProcessEnv(GOOGLE_CLIENT_SECRET_ENV);
  const origin = originOf();
  if (!clientId || !clientSecret || !origin) return null;
  return { clientId, clientSecret, redirectUri: `${origin}${GOOGLE_CALLBACK_PATH}` };
};

const buildGoogleDeps = (): GoogleDeps => ({
  ...buildDeps(),
  provider: createGoogleProvider(),
  config: configOf,
  cookieSecret: () => {
    const secret = secretOf();
    return secret && secret.length >= ACCOUNT_SECRET_MIN_LENGTH ? secret : null;
  },
});

export const getGoogleAvailability = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ available: boolean }> => {
    markNoStore();
    return { available: configOf() !== null };
  },
);

const startGoogleSchema = z.object({
  intent: z.enum([GoogleIntent.SignIn, GoogleIntent.Link]),
});

export const startGoogleAuth = createServerFn({ method: "POST" })
  .validator(startGoogleSchema)
  .handler(
    async ({
      data,
    }): Promise<
      { ok: true; url: string } | { ok: false; reason: AccountActionReason; message: string }
    > => {
      markNoStore();
      const caller = await callerOf();
      if (!caller) {
        return { ok: false, reason: AccountActionReason.Generic, message: ACCOUNT_GENERIC_MESSAGE };
      }
      const result = await runGoogleStart(buildGoogleDeps(), caller, readAccountToken(), data);
      if (!result.ok) return result;
      writeOauthCookie(result.cookie);
      return { ok: true, url: result.url };
    },
  );

const verifyGoogleLinkSchema = z.object({ code: z.string().trim().regex(CODE_PATTERN) });

export const verifyGoogleLinkCode = createServerFn({ method: "POST" })
  .validator(verifyGoogleLinkSchema)
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; message: string }> => {
    markNoStore();
    const caller = await callerOf();
    if (!caller) return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    const result = await runGoogleLinkVerify(
      buildGoogleDeps(),
      caller,
      readOauthCookie(),
      data.code,
      readAccountToken(),
    );
    if (!result.ok) return { ok: false, message: result.message };
    if (!writeAccountToken(result.token, result.expiresAt)) {
      logError(LOG_TAG, COOKIE_NOT_WRITTEN);
      return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    }
    clearOauthCookie();
    return { ok: true };
  });

const redirectTo = (origin: string, path: string) =>
  new Response(null, {
    status: REDIRECT_FOUND,
    headers: { Location: `${origin}${path}`, "Cache-Control": NO_STORE },
  });

export const handleGoogleCallback = async (request: Request): Promise<Response> => {
  const own = new URL(request.url).origin;
  const origin = originOf() ?? own;
  markNoStore();
  const caller = await callerWithoutOriginCheck();
  const url = new URL(request.url);
  const fail = () => {
    clearOauthCookie();
    return redirectTo(origin, GOOGLE_ERROR_PATH);
  };
  if (!caller) return fail();
  const result = await runGoogleCallback(
    buildGoogleDeps(),
    caller,
    {
      code: url.searchParams.get("code"),
      state: url.searchParams.get("state"),
      error: url.searchParams.get("error"),
    },
    readOauthCookie(),
    readAccountToken(),
  );
  if (result.kind === "signed_in" && !writeAccountToken(result.token, result.expiresAt)) {
    logError(LOG_TAG, COOKIE_NOT_WRITTEN);
    clearAccountToken();
    return fail();
  }
  if (result.kind === "signed_in") {
    clearOauthCookie();
    return redirectTo(origin, GOOGLE_DONE_PATH);
  }
  if (result.kind === "linked") {
    clearOauthCookie();
    return redirectTo(origin, GOOGLE_SETTINGS_PATH);
  }
  if (result.kind === "pending") {
    writeOauthCookie(result.cookie);
    return redirectTo(origin, GOOGLE_LINK_PATH);
  }
  return fail();
};
