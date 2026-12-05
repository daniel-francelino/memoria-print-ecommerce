import { verifyNewsletterUnsubscribeToken } from "@/lib/shared/email/newsletter-unsubscribe-token";
import { logError } from "@/lib/shared/logger";
import {
  ServiceRpc,
  ServiceRpcError,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { NEWSLETTER_CONSENT_VERSION } from "@/lib/site/newsletter/newsletter-consent";
import {
  NewsletterAccountSetStatus,
  NewsletterAccountState,
  NewsletterConfirmStatus,
  NewsletterFailure,
  NewsletterJoinStatus,
  NewsletterSource,
  NewsletterUnsubscribeStatus,
  newsletterAccountGetAnswerSchema,
  newsletterAccountSetAnswerSchema,
  newsletterConfirmAnswerSchema,
  newsletterEmailSchema,
  type ConfirmNewsletterOutput,
  type GetAccountNewsletterOutput,
  type JoinNewsletterInput,
  type JoinNewsletterOutput,
  type SetAccountNewsletterInput,
  type SetAccountNewsletterOutput,
  type UnsubscribeNewsletterOutput,
} from "@/lib/site/newsletter/newsletter-types";

export const NEWSLETTER_MIN_MS = 400;
export const NEWSLETTER_GLOBAL_KEY = "nl-join:global";
const MINUTE = "1 minute";
const HOUR = "1 hour";
const DAY = "1 day";
const JOIN_PER_IP = 5;
const JOIN_PER_IP_PER_DAY = 20;
const JOIN_PER_EMAIL = 3;
const JOIN_GLOBAL_PER_DAY = 2000;
const TOKEN_PER_IP = 10;
const ACCOUNT_READ_PER_IP = 240;
const ACCOUNT_WRITE_PER_IP = 30;
const EMAIL_SCOPE = "nl-join:em";
const IP_SCOPE = "nl-join:ip";
const IP_DAY_SCOPE = "nl-join:ipd";
const CONFIRM_SCOPE = "nl-confirm:ip";
const UNSUBSCRIBE_SCOPE = "nl-unsub:ip";
const ACCOUNT_READ_SCOPE = "nl-acct:ip";
const ACCOUNT_WRITE_SCOPE = "nl-acct-set:ip";
const RPC_OK = "ok";
const RPC_NONE = "none";

export type NewsletterDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  hmac: (value: string) => Promise<string>;
  unsubscribeSecret: () => string | null;
  tokenHash: (token: string) => Promise<string>;
  newToken: () => string;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export type NewsletterCaller = { ipHash: string };

const failureCode = (error: unknown) => (error instanceof ServiceRpcError ? error.code : "unknown");

const withFloor = async <T>(deps: NewsletterDeps, work: () => Promise<T>): Promise<T> => {
  const started = deps.now();
  const result = await work();
  const rest = NEWSLETTER_MIN_MS - (deps.now() - started);
  if (rest > 0) await deps.sleep(rest);
  return result;
};

export const runNewsletterJoin = (
  deps: NewsletterDeps,
  caller: NewsletterCaller,
  input: JoinNewsletterInput,
): Promise<JoinNewsletterOutput> =>
  withFloor(deps, async () => {
    if (input.website.trim() !== "") return { status: NewsletterJoinStatus.Sent };
    const email = newsletterEmailSchema.safeParse(input.email);
    if (!email.success || !input.consent) return { status: NewsletterJoinStatus.Invalid };
    const normalized = email.data.toLowerCase();
    const emailKey = await deps.hmac(normalized);
    const within =
      (await deps.allowed(`${IP_SCOPE}:${caller.ipHash}`, JOIN_PER_IP, MINUTE)) &&
      (await deps.allowed(`${IP_DAY_SCOPE}:${caller.ipHash}`, JOIN_PER_IP_PER_DAY, DAY)) &&
      (await deps.allowed(`${EMAIL_SCOPE}:${emailKey}`, JOIN_PER_EMAIL, HOUR)) &&
      (await deps.allowed(NEWSLETTER_GLOBAL_KEY, JOIN_GLOBAL_PER_DAY, DAY));
    if (!within) return { status: NewsletterJoinStatus.RateLimited };
    const token = deps.newToken();
    try {
      await deps.rpc(ServiceRpc.NewsletterJoin, {
        p_email: normalized,
        p_locale: input.locale,
        p_source: NewsletterSource.Home,
        p_consent_version: NEWSLETTER_CONSENT_VERSION,
        p_consent: true,
        p_token_hash: await deps.hmac(token),
        p_token: token,
      });
    } catch (error) {
      logError("[newsletter] join failed:", failureCode(error));
    }
    return { status: NewsletterJoinStatus.Sent };
  });

export const runNewsletterConfirm = async (
  deps: NewsletterDeps,
  caller: NewsletterCaller,
  token: string,
): Promise<ConfirmNewsletterOutput> => {
  if (!(await deps.allowed(`${CONFIRM_SCOPE}:${caller.ipHash}`, TOKEN_PER_IP, MINUTE))) {
    return { status: NewsletterConfirmStatus.Invalid };
  }
  try {
    const raw = await deps.rpc(ServiceRpc.NewsletterConfirm, {
      p_token_hash: await deps.hmac(token),
    });
    const parsed = newsletterConfirmAnswerSchema.safeParse(raw);
    if (parsed.success && parsed.data.status === NewsletterConfirmStatus.Confirmed) {
      return { status: NewsletterConfirmStatus.Confirmed };
    }
  } catch (error) {
    logError(`[newsletter] ${NewsletterFailure.ConfirmFailed}:`, failureCode(error));
  }
  return { status: NewsletterConfirmStatus.Invalid };
};

export const runNewsletterUnsubscribe = async (
  deps: NewsletterDeps,
  caller: NewsletterCaller,
  token: string,
): Promise<UnsubscribeNewsletterOutput> => {
  if (!(await deps.allowed(`${UNSUBSCRIBE_SCOPE}:${caller.ipHash}`, TOKEN_PER_IP, MINUTE))) {
    return { status: NewsletterUnsubscribeStatus.Invalid };
  }
  try {
    const secret = deps.unsubscribeSecret();
    const subscriberId = secret ? await verifyNewsletterUnsubscribeToken(secret, token) : null;
    if (!subscriberId) return { status: NewsletterUnsubscribeStatus.Invalid };
    const raw = await deps.rpc(ServiceRpc.NewsletterUnsubscribe, { p_id: subscriberId });
    const parsed = newsletterConfirmAnswerSchema.safeParse(raw);
    if (parsed.success && parsed.data.status === NewsletterUnsubscribeStatus.Unsubscribed) {
      return { status: NewsletterUnsubscribeStatus.Unsubscribed };
    }
  } catch (error) {
    logError(`[newsletter] ${NewsletterFailure.UnsubscribeFailed}:`, failureCode(error));
  }
  return { status: NewsletterUnsubscribeStatus.Invalid };
};

export const runGetAccountNewsletter = async (
  deps: NewsletterDeps,
  ipHash: string,
  token: string | null,
): Promise<GetAccountNewsletterOutput> => {
  if (!token) return { status: NewsletterAccountState.SignedOut };
  if (!(await deps.allowed(`${ACCOUNT_READ_SCOPE}:${ipHash}`, ACCOUNT_READ_PER_IP, HOUR))) {
    throw new Error(NewsletterFailure.AccountUnavailable);
  }
  try {
    const raw = await deps.rpc(ServiceRpc.NewsletterAccountGet, {
      p_token_hash: await deps.tokenHash(token),
    });
    const parsed = newsletterAccountGetAnswerSchema.parse(raw);
    if (parsed.status === RPC_NONE) return { status: NewsletterAccountState.SignedOut };
    return { status: parsed.subscribed ? NewsletterAccountState.On : NewsletterAccountState.Off };
  } catch (error) {
    logError(`[newsletter] ${NewsletterFailure.AccountGetFailed}:`, failureCode(error));
    throw new Error(NewsletterFailure.AccountUnavailable);
  }
};

export const runSetAccountNewsletter = async (
  deps: NewsletterDeps,
  ipHash: string,
  token: string | null,
  input: SetAccountNewsletterInput,
): Promise<SetAccountNewsletterOutput> => {
  if (!token) return { status: NewsletterAccountSetStatus.SignedOut };
  if (!(await deps.allowed(`${ACCOUNT_WRITE_SCOPE}:${ipHash}`, ACCOUNT_WRITE_PER_IP, HOUR))) {
    return { status: NewsletterAccountSetStatus.RateLimited };
  }
  try {
    const raw = await deps.rpc(ServiceRpc.NewsletterAccountSet, {
      p_token_hash: await deps.tokenHash(token),
      p_on: input.on,
      p_consent_version: NEWSLETTER_CONSENT_VERSION,
    });
    const parsed = newsletterAccountSetAnswerSchema.safeParse(raw);
    if (!parsed.success) return { status: NewsletterAccountSetStatus.Invalid };
    if (parsed.data.status === RPC_OK) return { status: NewsletterAccountSetStatus.Ok };
    if (parsed.data.status === RPC_NONE) return { status: NewsletterAccountSetStatus.SignedOut };
  } catch (error) {
    logError(`[newsletter] ${NewsletterFailure.AccountSetFailed}:`, failureCode(error));
  }
  return { status: NewsletterAccountSetStatus.Invalid };
};
