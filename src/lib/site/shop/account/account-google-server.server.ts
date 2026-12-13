import { getCookie, getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";
import type { Language } from "@/lib/shared/content/types";
import { LANGUAGE_COOKIE, isSupportedLanguage, languageFromHeader } from "@/lib/shared/language";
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
  createGoogleProvider,
  googleDonePath,
  googleErrorPath,
  googleLinkPath,
  googleSettingsPath,
  runGoogleCallback,
  type GoogleConfig,
  type GoogleDeps,
} from "@/lib/site/shop/account/account-google";
import {
  clearOauthCookie,
  readOauthCookie,
  writeOauthCookie,
} from "@/lib/site/shop/account/account-google-cookie";
import { claimAfterSignIn } from "@/lib/site/shop/cart-claim.server";
import { DEFAULT_SHOP_LANGUAGE } from "@/lib/site/shop/shop-texts";
import { redirectLocation } from "@/lib/site/shop/account/account-redirect";
import {
  buildDeps,
  callerWithoutOriginCheck,
  secretOf,
} from "@/lib/site/shop/account/account-server.server";

export const GOOGLE_CLIENT_ID_ENV = "GOOGLE_OAUTH_CLIENT_ID";
export const GOOGLE_CLIENT_SECRET_ENV = "GOOGLE_OAUTH_CLIENT_SECRET";
const SITE_URL_ENV = "SITE_URL";
const LOG_TAG = "account";
const COOKIE_NOT_WRITTEN = "account_cookie_not_written";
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

export const configOf = (): GoogleConfig | null => {
  const clientId = readProcessEnv(GOOGLE_CLIENT_ID_ENV);
  const clientSecret = readProcessEnv(GOOGLE_CLIENT_SECRET_ENV);
  const origin = originOf();
  if (!clientId || !clientSecret || !origin) return null;
  return { clientId, clientSecret, redirectUri: `${origin}${GOOGLE_CALLBACK_PATH}` };
};

export const buildGoogleDeps = (): GoogleDeps => ({
  ...buildDeps(),
  provider: createGoogleProvider(),
  config: configOf,
  cookieSecret: () => {
    const secret = secretOf();
    return secret && secret.length >= ACCOUNT_SECRET_MIN_LENGTH ? secret : null;
  },
});

const visitorLanguage = (): Language => {
  const chosen = getCookie(LANGUAGE_COOKIE);
  if (chosen && isSupportedLanguage(chosen)) return chosen;
  return languageFromHeader(getRequestHeader("accept-language")) ?? DEFAULT_SHOP_LANGUAGE;
};

const redirectTo = (origin: string | null, path: string) =>
  new Response(null, {
    status: REDIRECT_FOUND,
    headers: { Location: redirectLocation(origin, path), "Cache-Control": NO_STORE },
  });

export const handleGoogleCallback = async (request: Request): Promise<Response> => {
  const origin = originOf();
  markNoStore();
  const caller = await callerWithoutOriginCheck();
  const url = new URL(request.url);
  const language = visitorLanguage();
  const fail = () => {
    clearOauthCookie();
    return redirectTo(origin, googleErrorPath(language));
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
    await claimAfterSignIn(result.token);
    return redirectTo(origin, result.next || googleDonePath(language));
  }
  if (result.kind === "linked") {
    clearOauthCookie();
    return redirectTo(origin, googleSettingsPath(language));
  }
  if (result.kind === "pending") {
    writeOauthCookie(result.cookie);
    return redirectTo(origin, googleLinkPath(language));
  }
  return fail();
};
