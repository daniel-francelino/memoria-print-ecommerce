import { EMAIL_JOB_KIND, EMAIL_MAX_ATTEMPTS, EmailTemplate } from "@/lib/shared/email/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_CODE_DEFAULT_TTL_MINUTES,
  ACCOUNT_DEFAULT_EMAIL_LOCALE,
  ACCOUNT_INVALID_MESSAGE,
  AccountCodePurpose,
  AccountCodeStatus,
  AccountNext,
  AccountSessionStatus,
  AccountVerifyStatus,
  accountCodeAnswerSchema,
  accountCodeRequestMessage,
  accountSessionAnswerSchema,
  accountVerifyAnswerSchema,
  type AccountCodeOutcome,
  type AccountCodeRequest,
  type AccountCodeVerify,
  type AccountSessionResult,
  type AccountVerifyResult,
} from "@/lib/site/shop/account/account-types";

export const ACCOUNT_MIN_MS = 400;

export const ACCOUNT_SECRET_MIN_LENGTH = 32;

export const HOUR = "1 hour";
const SCOPE_REQUEST = "acct-req";
const SCOPE_VERIFY = "acct-ver";
export const GLOBAL_REQUEST_KEY = "acct-req:all";
export const GLOBAL_VERIFY_FAIL_KEY = "acct-vfail:all";
const REQUEST_PER_IP = 10;
const REQUEST_PER_EMAIL = 5;
export const REQUEST_PER_BLOCK = 40;
export const BLOCK_SEGMENT = "blk";
export const REQUEST_GLOBAL_PER_HOUR = 600;
const VERIFY_PER_IP = 30;
const VERIFY_PER_EMAIL = 20;
export const VERIFY_FAIL_GLOBAL_PER_HOUR = 300;
const CODE_DIGITS = 6;
const CODE_MODULUS = 10 ** CODE_DIGITS;
const UINT32_RANGE = 2 ** 32;
const UNBIASED_LIMIT = UINT32_RANGE - (UINT32_RANGE % CODE_MODULUS);
const UA_MAX = 80;
const PURPOSE_SEPARATOR = ":";

export const AccountFailure = {
  SecretMissing: "account_code_secret_missing",
  SecretTooShort: "account_code_secret_too_short",
  RequestGlobalCap: "account_request_global_cap",
  VerifyGlobalCap: "account_verify_global_cap",
  VerifyGuarded: "account_verify_guarded",
  RequestFailed: "account_code_request_failed",
  EnqueueFailed: "account_code_enqueue_failed",
  VerifyFailed: "account_code_verify_failed",
  SessionFailed: "account_session_failed",
  SignOutFailed: "account_sign_out_failed",
} as const;

export type AccountSecretProblem =
  typeof AccountFailure.SecretMissing | typeof AccountFailure.SecretTooShort;

export type AccountDeps = {
  secretProblem: () => AccountSecretProblem | null;
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  hmac: (value: string) => Promise<string>;
  codeHash: (email: string, purpose: AccountCodePurpose, code: string) => Promise<string | null>;
  newCode: () => string;
  newToken: () => string;
  tokenHash: (token: string) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  fail: (reason: string) => void;
};

export type AccountCaller = {
  ipHash: string;
  ipBlockHash: string | null;
  ipBytea: string;
  uaLabel: string | null;
  country: string | null;
};

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const generateCode = (
  random: (buffer: Uint32Array) => Uint32Array = (buffer) => crypto.getRandomValues(buffer),
): string => {
  const buffer = new Uint32Array(1);
  for (;;) {
    const value = random(buffer)[0] ?? UINT32_RANGE;
    if (value < UNBIASED_LIMIT) return String(value % CODE_MODULUS).padStart(CODE_DIGITS, "0");
  }
};

export const codeHmacHex = async (
  secret: string,
  email: string,
  purpose: AccountCodePurpose,
  code: string,
): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const message = [normalizeEmail(email), purpose, code].join(PURPOSE_SEPARATOR);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toHex(new Uint8Array(mac));
};

const BROWSERS: readonly [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\//, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

const SYSTEMS: readonly [RegExp, string][] = [
  [/Windows/, "Windows"],
  [/Android/, "Android"],
  [/iPhone|iPad|iPod/, "iOS"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux/, "Linux"],
];

const UA_JOINER = " on ";

export const uaLabelOf = (userAgent: string | null | undefined): string | null => {
  if (!userAgent) return null;
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const label = [browser, system].filter(Boolean).join(UA_JOINER);
  return label ? label.slice(0, UA_MAX) : null;
};

export const withFloor = async <T>(
  deps: AccountDeps,
  work: () => Promise<T>,
  floorMs: number = ACCOUNT_MIN_MS,
): Promise<T> => {
  const started = deps.now();
  const result = await work();
  const rest = floorMs - (deps.now() - started);
  if (rest > 0) await deps.sleep(rest);
  return result;
};

export const withinLimits = async (
  deps: AccountDeps,
  scope: string,
  caller: AccountCaller,
  email: string,
  perIp: number,
  perEmail: number,
) => {
  if (!(await deps.allowed(`${scope}:ip:${caller.ipHash}`, perIp, HOUR))) return false;
  const emailKey = await deps.hmac(email);
  if (emailKey === "") return false;
  return deps.allowed(`${scope}:em:${emailKey}`, perEmail, HOUR);
};

export const withinBlock = async (
  deps: AccountDeps,
  scope: string,
  caller: AccountCaller,
  perBlock: number,
) =>
  caller.ipBlockHash === null ||
  deps.allowed(`${scope}:${BLOCK_SEGMENT}:${caller.ipBlockHash}`, perBlock, HOUR);

const requestArgs = (
  email: string,
  purpose: AccountCodePurpose,
  codeHash: string | null,
  locale: string | undefined,
  caller: AccountCaller,
) => ({
  p_email: email,
  p_purpose: purpose,
  p_code_hash: codeHash,
  p_locale: locale ?? ACCOUNT_DEFAULT_EMAIL_LOCALE,
  p_ip_hash: caller.ipBytea,
});

export const enqueueAccountCode = async (
  deps: AccountDeps,
  email: string,
  code: string,
  stored: { codeId: string; expiresAt: string; ttlMinutes: number; locale: string },
  purpose?: AccountCodePurpose,
) => {
  try {
    await deps.rpc(ServiceRpc.JobsEnqueue, {
      p_kind: EMAIL_JOB_KIND,
      p_dedupe_key: `${EMAIL_JOB_KIND}:account_code:${stored.codeId}`,
      p_payload: {
        template: EmailTemplate.AccountCode,
        to: email,
        locale: stored.locale,
        codeId: stored.codeId,
        code,
        expiresAt: stored.expiresAt,
        ttlMinutes: stored.ttlMinutes,
        ...(purpose ? { purpose } : {}),
      },
      p_max_attempts: EMAIL_MAX_ATTEMPTS,
    });
  } catch {
    deps.fail(AccountFailure.EnqueueFailed);
  }
};

export const runAccountCodeRequest = (
  deps: AccountDeps,
  caller: AccountCaller,
  input: AccountCodeRequest,
): Promise<AccountCodeOutcome> =>
  withFloor(deps, async () => {
    const email = normalizeEmail(input.email);
    let ttlMinutes = ACCOUNT_CODE_DEFAULT_TTL_MINUTES;
    const settle = (raw: unknown) => {
      const parsed = accountCodeAnswerSchema.safeParse(raw);
      if (parsed.success) ttlMinutes = parsed.data.ttlMinutes;
      return parsed.success ? parsed.data : null;
    };
    const answer = () => ({ ok: true as const, message: accountCodeRequestMessage(ttlMinutes) });
    const probe = async () => {
      try {
        settle(
          await deps.rpc(
            ServiceRpc.CustomerLoginRequest,
            requestArgs(email, input.purpose, null, undefined, caller),
          ),
        );
      } catch {
        deps.fail(AccountFailure.RequestFailed);
      }
      return answer();
    };

    if (
      !(await withinLimits(
        deps,
        SCOPE_REQUEST,
        caller,
        email,
        REQUEST_PER_IP,
        REQUEST_PER_EMAIL,
      )) ||
      !(await withinBlock(deps, SCOPE_REQUEST, caller, REQUEST_PER_BLOCK))
    ) {
      return probe();
    }
    if (!(await deps.allowed(GLOBAL_REQUEST_KEY, REQUEST_GLOBAL_PER_HOUR, HOUR))) {
      deps.fail(AccountFailure.RequestGlobalCap);
      return probe();
    }
    const secretProblem = deps.secretProblem();
    if (secretProblem) {
      deps.fail(secretProblem);
      return probe();
    }
    const code = deps.newCode();
    const hash = await deps.codeHash(email, input.purpose, code);
    if (hash === null) {
      deps.fail(AccountFailure.SecretMissing);
      return probe();
    }
    let stored: ReturnType<typeof settle>;
    try {
      stored = settle(
        await deps.rpc(
          ServiceRpc.CustomerLoginRequest,
          requestArgs(email, input.purpose, hash, input.locale, caller),
        ),
      );
    } catch {
      deps.fail(AccountFailure.RequestFailed);
      return answer();
    }
    if (stored?.status !== AccountCodeStatus.Stored) return answer();
    await enqueueAccountCode(deps, email, code, stored);
    return answer();
  });

export const runAccountCodeVerify = (
  deps: AccountDeps,
  caller: AccountCaller,
  input: AccountCodeVerify,
  previousToken: string | null = null,
): Promise<AccountVerifyResult> =>
  withFloor(deps, async () => {
    const invalid = { ok: false as const, message: ACCOUNT_INVALID_MESSAGE };
    const email = normalizeEmail(input.email);
    if (!(await withinLimits(deps, SCOPE_VERIFY, caller, email, VERIFY_PER_IP, VERIFY_PER_EMAIL))) {
      return invalid;
    }
    const secretProblem = deps.secretProblem();
    if (secretProblem) {
      deps.fail(secretProblem);
      return invalid;
    }
    const hash = await deps.codeHash(email, input.purpose, input.code);
    if (hash === null) {
      deps.fail(AccountFailure.SecretMissing);
      return invalid;
    }
    const token = deps.newToken();
    try {
      const raw = await deps.rpc(ServiceRpc.CustomerLoginVerify, {
        p_email: email,
        p_purpose: input.purpose,
        p_code_hash: hash,
        p_token_hash: await deps.tokenHash(token),
        p_ua_label: caller.uaLabel,
        p_country: caller.country,
        p_ip_hash: caller.ipBytea,
        p_prev_token_hash: previousToken ? await deps.tokenHash(previousToken) : null,
      });
      const parsed = accountVerifyAnswerSchema.safeParse(raw);
      if (parsed.success && parsed.data.status === AccountVerifyStatus.Ok) {
        return {
          ok: true as const,
          next:
            input.purpose === AccountCodePurpose.Reset
              ? AccountNext.SetPassword
              : AccountNext.Orders,
          token,
          expiresAt: parsed.data.sessionExpiresAt,
        };
      }
      if (parsed.success && "capped" in parsed.data && parsed.data.capped) {
        deps.fail(AccountFailure.VerifyGuarded);
      }
      const globalOk =
        !parsed.success ||
        (await deps.allowed(GLOBAL_VERIFY_FAIL_KEY, VERIFY_FAIL_GLOBAL_PER_HOUR, HOUR));
      if (!globalOk) deps.fail(AccountFailure.VerifyGlobalCap);
    } catch {
      deps.fail(AccountFailure.VerifyFailed);
    }
    return invalid;
  });

export const runAccountSession = async (
  deps: AccountDeps,
  token: string | null,
): Promise<AccountSessionResult> => {
  const signedOut = (stale: boolean): AccountSessionResult => ({
    view: { signedIn: false },
    stale,
  });
  if (!token) return signedOut(false);
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerSessionGet, {
      p_token_hash: await deps.tokenHash(token),
    });
    const parsed = accountSessionAnswerSchema.safeParse(raw);
    if (!parsed.success) return signedOut(false);
    if (parsed.data.status === AccountSessionStatus.Rotated) return signedOut(false);
    if (parsed.data.status === AccountSessionStatus.None) return signedOut(true);
    const {
      email,
      locale,
      version,
      name,
      firstName,
      lastName,
      phone,
      phoneCountry,
      credentials,
      stepUpActive,
    } = parsed.data;
    return {
      view: {
        signedIn: true,
        email,
        locale,
        version,
        name,
        firstName,
        lastName,
        phone,
        phoneCountry,
        credentials,
        stepUpActive,
      },
      stale: false,
    };
  } catch {
    deps.fail(AccountFailure.SessionFailed);
    return signedOut(false);
  }
};

export const runAccountSignOut = async (
  deps: AccountDeps,
  token: string | null,
): Promise<{ ok: boolean }> => {
  if (!token) return { ok: true };
  try {
    await deps.rpc(ServiceRpc.CustomerSessionRevoke, {
      p_token_hash: await deps.tokenHash(token),
    });
    return { ok: true };
  } catch {
    deps.fail(AccountFailure.SignOutFailed);
    return { ok: false };
  }
};
