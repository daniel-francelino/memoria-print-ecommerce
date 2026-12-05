import { logError } from "@/lib/shared/logger";
import {
  ServiceRpc,
  ServiceRpcError,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  CONSENT_GIVEN_MESSAGE,
  FunnelStatus,
  WAITLIST_CONFIRMED_MESSAGE,
  WAITLIST_CONSENT_VERSION,
  WAITLIST_FORGOTTEN_MESSAGE,
  WAITLIST_JOINED_MESSAGE,
  WAITLIST_TOKEN_INVALID_MESSAGE,
  WAITLIST_TOO_MANY_MESSAGE,
  type FunnelEventInput,
  type FunnelOutcome,
  type WaitlistJoin,
  type WaitlistOutcome,
  type WaitlistTokenOutcome,
} from "@/lib/site/shop/waitlist-types";

export const WAITLIST_MIN_MS = 400;
export const WAITLIST_GLOBAL_KEY = "wl-join:global";
const MINUTE = "1 minute";
const HOUR = "1 hour";
const DAY = "1 day";
const JOIN_PER_IP = 5;
const JOIN_PER_EMAIL = 3;
const JOIN_GLOBAL_PER_DAY = 2000;
const FUNNEL_PER_IP = 60;
const TOKEN_PER_IP = 10;
const CONSENT_PER_IP = 20;
const TokenAction = { Confirm: "confirm", Forget: "forget" } as const;
type TokenAction = (typeof TokenAction)[keyof typeof TokenAction];

export type WaitlistDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  hmac: (value: string) => Promise<string>;
  newToken: () => string;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export type WaitlistCaller = { ipHash: string };

const failureCode = (error: unknown) => (error instanceof ServiceRpcError ? error.code : "unknown");

const withFloor = async <T>(deps: WaitlistDeps, work: () => Promise<T>): Promise<T> => {
  const started = deps.now();
  const result = await work();
  const rest = WAITLIST_MIN_MS - (deps.now() - started);
  if (rest > 0) await deps.sleep(rest);
  return result;
};

export const runWaitlistJoin = (
  deps: WaitlistDeps,
  caller: WaitlistCaller,
  input: WaitlistJoin,
): Promise<WaitlistOutcome> =>
  withFloor(deps, async () => {
    const emailKey = await deps.hmac(input.email.trim().toLowerCase());
    const within =
      (await deps.allowed(`wl-join:ip:${caller.ipHash}`, JOIN_PER_IP, MINUTE)) &&
      (await deps.allowed(`wl-join:em:${emailKey}`, JOIN_PER_EMAIL, HOUR)) &&
      (await deps.allowed(WAITLIST_GLOBAL_KEY, JOIN_GLOBAL_PER_DAY, DAY));
    if (!within) return { ok: false, message: WAITLIST_TOO_MANY_MESSAGE };
    const token = deps.newToken();
    try {
      await deps.rpc(ServiceRpc.ShopWaitlistJoin, {
        p_email: input.email,
        p_country: input.country,
        p_locale: input.locale,
        p_consent_version: WAITLIST_CONSENT_VERSION,
        p_consent: input.consent,
        p_token_hash: await deps.hmac(token),
        p_token: token,
      });
    } catch (error) {
      logError("[waitlist] join failed:", failureCode(error));
    }
    return { ok: true, message: WAITLIST_JOINED_MESSAGE };
  });

const runTokenAction = async (
  deps: WaitlistDeps,
  caller: WaitlistCaller,
  action: TokenAction,
  token: string,
): Promise<WaitlistTokenOutcome> => {
  if (!(await deps.allowed(`wl-${action}:ip:${caller.ipHash}`, TOKEN_PER_IP, MINUTE))) {
    return { ok: false, message: WAITLIST_TOO_MANY_MESSAGE };
  }
  const forget = action === TokenAction.Forget;
  try {
    const raw = await deps.rpc(
      forget ? ServiceRpc.ShopWaitlistForget : ServiceRpc.ShopWaitlistConfirm,
      { p_token_hash: await deps.hmac(token) },
    );
    const status = (raw as { status?: unknown } | null)?.status;
    if (status === (forget ? "forgotten" : "confirmed")) {
      return {
        ok: true,
        message: forget ? WAITLIST_FORGOTTEN_MESSAGE : WAITLIST_CONFIRMED_MESSAGE,
      };
    }
  } catch (error) {
    logError(`[waitlist] ${action} failed:`, failureCode(error));
  }
  return { ok: false, message: WAITLIST_TOKEN_INVALID_MESSAGE };
};

export const runWaitlistConfirm = (deps: WaitlistDeps, caller: WaitlistCaller, token: string) =>
  runTokenAction(deps, caller, TokenAction.Confirm, token);

export const runWaitlistForget = (deps: WaitlistDeps, caller: WaitlistCaller, token: string) =>
  runTokenAction(deps, caller, TokenAction.Forget, token);

export const runGiveConsent = async (
  deps: WaitlistDeps,
  caller: WaitlistCaller,
  writeVisitor: () => void,
): Promise<WaitlistTokenOutcome> => {
  if (!(await deps.allowed(`wl-consent:ip:${caller.ipHash}`, CONSENT_PER_IP, MINUTE))) {
    return { ok: false, message: WAITLIST_TOO_MANY_MESSAGE };
  }
  writeVisitor();
  return { ok: true, message: CONSENT_GIVEN_MESSAGE };
};

export const runFunnelRecord = async (
  deps: WaitlistDeps,
  caller: WaitlistCaller,
  visitorId: string | null,
  input: FunnelEventInput,
): Promise<FunnelOutcome> => {
  if (!visitorId) return { ok: true };
  if (!(await deps.allowed(`wl-funnel:ip:${caller.ipHash}`, FUNNEL_PER_IP, MINUTE))) {
    return { ok: false };
  }
  try {
    const raw = await deps.rpc(ServiceRpc.ShopFunnelRecord, {
      p_event: input.event,
      p_country: input.country ?? null,
      p_locale: input.locale ?? null,
      p_visitor_hash: await deps.hmac(`visitor:${visitorId}`),
      p_consent: true,
    });
    const status = (raw as { status?: unknown } | null)?.status;
    return { ok: status === FunnelStatus.Recorded || status === FunnelStatus.Skipped };
  } catch (error) {
    logError("[waitlist] funnel failed:", failureCode(error));
    return { ok: false };
  }
};
