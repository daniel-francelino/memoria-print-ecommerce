import { z } from "zod";
import { AccountRoute, accountPath, accountRootPath } from "@/lib/shared/content/store-paths";
import type { Language } from "@/lib/shared/content/types";
import { safeReturnTo } from "@/lib/site/shop/account/account-paths";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_MIN_MS,
  AccountFailure,
  GLOBAL_VERIFY_FAIL_KEY,
  HOUR,
  VERIFY_FAIL_GLOBAL_PER_HOUR,
  enqueueAccountCode,
  normalizeEmail,
  withFloor,
  withinBlock,
  type AccountCaller,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_INVALID_MESSAGE,
  AccountActionReason,
  AccountCodePurpose,
  AccountStatus,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";

export const GoogleIntent = { SignIn: "signin", Link: "link" } as const;
export type GoogleIntent = (typeof GoogleIntent)[keyof typeof GoogleIntent];

export const GoogleFailure = {
  ConfigMissing: "google_oauth_config_missing",
  CookieSecretMissing: "google_oauth_cookie_secret_missing",
  StartFailed: "google_oauth_start_failed",
  CompleteFailed: "google_oauth_complete_failed",
  LinkVerifyFailed: "google_oauth_link_verify_failed",
  ExchangeFailed: "google_oauth_exchange_failed",
  TokenRejected: "google_oauth_token_rejected",
  StartGlobalCap: "google_oauth_start_global_cap",
  CallbackGlobalCap: "google_oauth_callback_global_cap",
} as const;

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_SCOPE = "openid email";
export const GOOGLE_CALLBACK_PATH = "/account/google/callback";
const GOOGLE_ERROR_QUERY = "?error=oauth";
export const googleErrorPath = (language: Language) =>
  `${accountPath(language, AccountRoute.SignIn)}${GOOGLE_ERROR_QUERY}`;
export const googleLinkPath = (language: Language) => accountPath(language, AccountRoute.Link);
export const googleDonePath = (language: Language) => accountRootPath(language);
export const googleSettingsPath = (language: Language) =>
  accountPath(language, AccountRoute.Settings);
export const GOOGLE_STEP_UP_REQUIRED_MESSAGE = "Confirme a sua identidade antes de continuar.";

const ISSUERS: readonly string[] = ["https://accounts.google.com", "accounts.google.com"];
const SCOPE_START = "acct-gstart";
const SCOPE_CALLBACK = "acct-gcb";
const SCOPE_LINK = "acct-glink";
const START_GLOBAL_KEY = "acct-gstart:all";
const CALLBACK_GLOBAL_KEY = "acct-gcb:all";
const START_PER_IP = 20;
const START_PER_BLOCK = 60;
const CALLBACK_PER_IP = 20;
const CALLBACK_PER_BLOCK = 60;
const LINK_PER_IP = 30;
const LINK_PER_FLOW = 20;
const GLOBAL_PER_HOUR = 600;
const TOKEN_TIMEOUT_MS = 8000;
const CODE_MAX = 2048;
const STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const COOKIE_PREFIX = "mp-oauth-cookie:";
const COOKIE_SEPARATOR = ".";
const FORM_CONTENT_TYPE = "application/x-www-form-urlencoded";
const SECONDS = 1000;
const IAT_SKEW_MS = 5 * 60 * SECONDS;

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

export type GoogleExchangeInput = GoogleConfig & { code: string; verifier: string };

export type GoogleProvider = {
  exchangeCode: (input: GoogleExchangeInput) => Promise<string | null>;
};

export type GoogleDeps = AccountDeps & {
  provider: GoogleProvider;
  config: () => GoogleConfig | null;
  cookieSecret: () => string | null;
};

export type GoogleCookie = {
  state: string;
  verifier: string;
  nonce: string;
  email: string;
  next: string;
};

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const encoder = new TextEncoder();

const SUBKEY_LABEL = "mp-subkey:oauth-cookie";

const hmacKey = async (secret: string) => {
  const root = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const derived = await crypto.subtle.sign("HMAC", root, encoder.encode(SUBKEY_LABEL));
  return crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
};

const sign = async (secret: string, payload: string) =>
  base64Url(
    new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        await hmacKey(secret),
        encoder.encode(COOKIE_PREFIX + payload),
      ),
    ),
  );

const sameText = (left: string, right: string) => {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
};

export const pkceChallenge = async (verifier: string) =>
  base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))));

const encodeText = (text: string) => base64Url(encoder.encode(text));

const decodeText = (value: string): string | null => {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
};

export const signGoogleCookie = async (secret: string, cookie: GoogleCookie) => {
  const payload = [
    cookie.state,
    cookie.verifier,
    cookie.nonce,
    encodeText(cookie.email),
    encodeText(cookie.next),
  ].join(COOKIE_SEPARATOR);
  return `${payload}${COOKIE_SEPARATOR}${await sign(secret, payload)}`;
};

export const readGoogleCookie = async (
  secret: string,
  raw: string | null | undefined,
): Promise<GoogleCookie | null> => {
  if (!raw) return null;
  const parts = raw.split(COOKIE_SEPARATOR);
  if (parts.length !== 6) return null;
  const [state, verifier, nonce, emailPart, nextPart, mac] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const expected = await sign(
    secret,
    [state, verifier, nonce, emailPart, nextPart].join(COOKIE_SEPARATOR),
  );
  if (!sameText(mac, expected) || !STATE_PATTERN.test(state)) return null;
  const email = decodeText(emailPart);
  const nextRaw = decodeText(nextPart);
  if (email === null || nextRaw === null) return null;
  const next = safeReturnTo(nextRaw) ?? "";
  const pending = verifier === "" && nonce === "" && email !== "";
  const started = STATE_PATTERN.test(verifier) && STATE_PATTERN.test(nonce) && email === "";
  return pending || started ? { state, verifier, nonce, email, next } : null;
};

const claimsSchema = z.object({
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  exp: z.number(),
  nonce: z.string(),
  azp: z.string().optional(),
  iat: z.number().optional(),
  sub: z.string().min(1).max(255),
  email: z.string().min(3).max(254),
  email_verified: z.union([z.boolean(), z.literal("true"), z.literal("false")]),
});

const decodePayload = (token: string): unknown => {
  const segments = token.split(".");
  if (segments.length !== 3 || !segments[1]) return null;
  try {
    const padded = segments[1].replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
};

export type GoogleIdentity = { sub: string; email: string };

export const parseGoogleIdToken = (
  idToken: string,
  expected: { clientId: string; nonce: string; nowMs: number },
): GoogleIdentity | null => {
  const parsed = claimsSchema.safeParse(decodePayload(idToken));
  if (!parsed.success) return null;
  const claims = parsed.data;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (
    !ISSUERS.includes(claims.iss) ||
    !audiences.includes(expected.clientId) ||
    claims.exp * SECONDS <= expected.nowMs ||
    (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== expected.clientId) ||
    (claims.iat !== undefined && claims.iat * SECONDS > expected.nowMs + IAT_SKEW_MS) ||
    !sameText(claims.nonce, expected.nonce) ||
    !verified
  ) {
    return null;
  }
  return { sub: claims.sub, email: normalizeEmail(claims.email) };
};

export const createGoogleProvider = (fetcher: typeof fetch = fetch): GoogleProvider => ({
  exchangeCode: async (input) => {
    try {
      const response = await fetcher(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: { "content-type": FORM_CONTENT_TYPE },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: input.code,
          code_verifier: input.verifier,
          client_id: input.clientId,
          client_secret: input.clientSecret,
          redirect_uri: input.redirectUri,
        }),
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { id_token?: unknown };
      return typeof body.id_token === "string" ? body.id_token : null;
    } catch {
      return null;
    }
  },
});

export const buildGoogleAuthUrl = (
  config: GoogleConfig,
  parts: { state: string; nonce: string; challenge: string },
) => {
  const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPE,
    state: parts.state,
    nonce: parts.nonce,
    code_challenge: parts.challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
};

const startAnswerSchema = z.union([
  z.object({ status: z.literal(AccountStatus.Ok) }),
  z.object({ status: z.literal(AccountStatus.StepUpRequired) }),
  z.object({ status: z.literal(AccountStatus.Invalid) }),
]);

const linkPendingAnswerSchema = z.object({
  status: z.literal("pending"),
  ttlMinutes: z.number().int().positive(),
  codeId: z.string().uuid(),
  expiresAt: z.string().datetime({ offset: true }),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
});

export const completeAnswerSchema = z.union([
  z.object({
    status: z.literal("signed_in"),
    sessionExpiresAt: z.string().datetime({ offset: true }),
    newAccount: z.boolean(),
  }),
  z.object({ status: z.literal("linked") }),
  linkPendingAnswerSchema,
  z.object({ status: z.literal(AccountStatus.Invalid) }),
]);

const linkVerifyAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountStatus.Ok),
    sessionExpiresAt: z.string().datetime({ offset: true }),
  }),
  z.object({ status: z.literal(AccountStatus.Invalid), capped: z.boolean().optional() }),
]);

export type GoogleStartResult =
  | { ok: true; url: string; cookie: string }
  | { ok: false; reason: AccountActionReason; message: string };

const startRefused = (): GoogleStartResult => ({
  ok: false,
  reason: AccountActionReason.Generic,
  message: ACCOUNT_GENERIC_MESSAGE,
});

export const runGoogleStart = async (
  deps: GoogleDeps,
  caller: AccountCaller,
  sessionToken: string | null,
  input: { intent: GoogleIntent; returnTo?: string | undefined },
): Promise<GoogleStartResult> => {
  if (
    !(await deps.allowed(`${SCOPE_START}:ip:${caller.ipHash}`, START_PER_IP, HOUR)) ||
    !(await withinBlock(deps, SCOPE_START, caller, START_PER_BLOCK))
  ) {
    return startRefused();
  }
  if (!(await deps.allowed(START_GLOBAL_KEY, GLOBAL_PER_HOUR, HOUR))) {
    deps.fail(GoogleFailure.StartGlobalCap);
    return startRefused();
  }
  if (input.intent === GoogleIntent.Link && !sessionToken) return startRefused();
  const config = deps.config();
  if (!config) {
    deps.fail(GoogleFailure.ConfigMissing);
    return startRefused();
  }
  const secret = deps.cookieSecret();
  if (!secret) {
    deps.fail(GoogleFailure.CookieSecretMissing);
    return startRefused();
  }
  const state = deps.newToken();
  const verifier = deps.newToken();
  const nonce = deps.newToken();
  try {
    const parsed = startAnswerSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerOauthStart, {
        p_state_hash: await deps.tokenHash(state),
        p_intent: input.intent,
        p_token_hash: sessionToken ? await deps.tokenHash(sessionToken) : null,
      }),
    );
    if (!parsed.success || parsed.data.status === AccountStatus.Invalid) return startRefused();
    if (parsed.data.status === AccountStatus.StepUpRequired) {
      return {
        ok: false,
        reason: AccountActionReason.StepUpRequired,
        message: GOOGLE_STEP_UP_REQUIRED_MESSAGE,
      };
    }
  } catch {
    deps.fail(GoogleFailure.StartFailed);
    return startRefused();
  }
  return {
    ok: true,
    url: buildGoogleAuthUrl(config, { state, nonce, challenge: await pkceChallenge(verifier) }),
    cookie: await signGoogleCookie(secret, {
      state,
      verifier,
      nonce,
      email: "",
      next: input.intent === GoogleIntent.SignIn ? (safeReturnTo(input.returnTo) ?? "") : "",
    }),
  };
};

export type GoogleCallbackResult =
  | { kind: "signed_in"; token: string; expiresAt: string; next: string }
  | { kind: "linked" }
  | { kind: "pending"; cookie: string }
  | { kind: "error" };

const callbackError: GoogleCallbackResult = { kind: "error" };

export type GoogleCallbackParams = {
  code: string | null;
  state: string | null;
  error: string | null;
};

export const runGoogleCallback = async (
  deps: GoogleDeps,
  caller: AccountCaller,
  params: GoogleCallbackParams,
  rawCookie: string | null,
  sessionToken: string | null,
): Promise<GoogleCallbackResult> => {
  if (
    !(await deps.allowed(`${SCOPE_CALLBACK}:ip:${caller.ipHash}`, CALLBACK_PER_IP, HOUR)) ||
    !(await withinBlock(deps, SCOPE_CALLBACK, caller, CALLBACK_PER_BLOCK))
  ) {
    return callbackError;
  }
  if (!(await deps.allowed(CALLBACK_GLOBAL_KEY, GLOBAL_PER_HOUR, HOUR))) {
    deps.fail(GoogleFailure.CallbackGlobalCap);
    return callbackError;
  }
  const { code, state, error } = params;
  if (error || !code || code.length > CODE_MAX || !state || !STATE_PATTERN.test(state)) {
    return callbackError;
  }
  const config = deps.config();
  if (!config) {
    deps.fail(GoogleFailure.ConfigMissing);
    return callbackError;
  }
  const secret = deps.cookieSecret();
  if (!secret) {
    deps.fail(GoogleFailure.CookieSecretMissing);
    return callbackError;
  }
  const cookie = await readGoogleCookie(secret, rawCookie);
  if (!cookie || cookie.verifier === "" || !sameText(cookie.state, state)) return callbackError;
  const idToken = await deps.provider.exchangeCode({ ...config, code, verifier: cookie.verifier });
  if (!idToken) {
    deps.fail(GoogleFailure.ExchangeFailed);
    return callbackError;
  }
  const identity = parseGoogleIdToken(idToken, {
    clientId: config.clientId,
    nonce: cookie.nonce,
    nowMs: deps.now(),
  });
  if (!identity) {
    deps.fail(GoogleFailure.TokenRejected);
    return callbackError;
  }
  const linkCode = deps.newCode();
  const linkHash = deps.secretProblem()
    ? null
    : await deps.codeHash(identity.email, AccountCodePurpose.LinkGoogle, linkCode);
  const token = deps.newToken();
  try {
    const parsed = completeAnswerSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerOauthComplete, {
        p_state_hash: await deps.tokenHash(state),
        p_sub: identity.sub,
        p_email: identity.email,
        p_email_verified: true,
        p_code_hash: linkHash,
        p_ip_hash: caller.ipBytea,
        p_token_hash: await deps.tokenHash(token),
        p_ua_label: caller.uaLabel,
        p_country: caller.country,
        p_prev_token_hash: sessionToken ? await deps.tokenHash(sessionToken) : null,
      }),
    );
    if (!parsed.success) return callbackError;
    const answer = parsed.data;
    if (answer.status === "signed_in") {
      return { kind: "signed_in", token, expiresAt: answer.sessionExpiresAt, next: cookie.next };
    }
    if (answer.status === "linked") return { kind: "linked" };
    if (answer.status === "pending") {
      await enqueueAccountCode(
        deps,
        identity.email,
        linkCode,
        answer,
        AccountCodePurpose.LinkGoogle,
      );
      return {
        kind: "pending",
        cookie: await signGoogleCookie(secret, {
          state,
          verifier: "",
          nonce: "",
          email: identity.email,
          next: cookie.next,
        }),
      };
    }
  } catch {
    deps.fail(GoogleFailure.CompleteFailed);
  }
  return callbackError;
};

export type GoogleLinkVerifyResult =
  { ok: true; token: string; expiresAt: string; next: string } | { ok: false; message: string };

export const runGoogleLinkVerify = (
  deps: GoogleDeps,
  caller: AccountCaller,
  rawCookie: string | null,
  code: string,
  sessionToken: string | null,
): Promise<GoogleLinkVerifyResult> =>
  withFloor(
    deps,
    async () => {
      const invalid = { ok: false as const, message: ACCOUNT_INVALID_MESSAGE };
      if (!(await deps.allowed(`${SCOPE_LINK}:ip:${caller.ipHash}`, LINK_PER_IP, HOUR))) {
        return invalid;
      }
      const secret = deps.cookieSecret();
      if (!secret) {
        deps.fail(GoogleFailure.CookieSecretMissing);
        return invalid;
      }
      const cookie = await readGoogleCookie(secret, rawCookie);
      if (!cookie || cookie.verifier !== "") return invalid;
      const stateHash = await deps.tokenHash(cookie.state);
      if (!(await deps.allowed(`${SCOPE_LINK}:fl:${stateHash}`, LINK_PER_FLOW, HOUR))) {
        return invalid;
      }
      const secretProblem = deps.secretProblem();
      if (secretProblem) {
        deps.fail(secretProblem);
        return invalid;
      }
      const hash = await deps.codeHash(cookie.email, AccountCodePurpose.LinkGoogle, code);
      if (hash === null) {
        deps.fail(AccountFailure.SecretMissing);
        return invalid;
      }
      const token = deps.newToken();
      try {
        const parsed = linkVerifyAnswerSchema.safeParse(
          await deps.rpc(ServiceRpc.CustomerGoogleLinkVerify, {
            p_state_hash: stateHash,
            p_code_hash: hash,
            p_token_hash: await deps.tokenHash(token),
            p_ua_label: caller.uaLabel,
            p_country: caller.country,
            p_ip_hash: caller.ipBytea,
            p_prev_token_hash: sessionToken ? await deps.tokenHash(sessionToken) : null,
          }),
        );
        if (parsed.success && parsed.data.status === AccountStatus.Ok) {
          return {
            ok: true as const,
            token,
            expiresAt: parsed.data.sessionExpiresAt,
            next: cookie.next,
          };
        }
        if (parsed.success && "capped" in parsed.data && parsed.data.capped) {
          deps.fail(AccountFailure.VerifyGuarded);
        }
        if (!(await deps.allowed(GLOBAL_VERIFY_FAIL_KEY, VERIFY_FAIL_GLOBAL_PER_HOUR, HOUR))) {
          deps.fail(AccountFailure.VerifyGlobalCap);
        }
      } catch {
        deps.fail(GoogleFailure.LinkVerifyFailed);
      }
      return invalid;
    },
    ACCOUNT_MIN_MS,
  );

export const googleLinkOutcome = (result: GoogleLinkVerifyResult): AccountActionOutcome =>
  result.ok
    ? { ok: true }
    : { ok: false, reason: AccountActionReason.Generic, message: result.message };
