import { z } from "zod";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_MIN_MS,
  AccountFailure,
  normalizeEmail,
  runAccountSession,
  withFloor,
  withinLimits,
  type AccountCaller,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  AccountActionReason,
  AccountStatus,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";

export const ERASE_SCOPE = "acct-erase";
export const ERASE_PER_IP_HOUR = 3;
export const ERASE_PER_ACCOUNT_DAY = 3;
export const ERASE_DAY = "1 day";
const ERASE_HMAC_DOMAIN = "erase";
const HMAC_SEPARATOR = ":";
const ERASE_SUBKEY_LABEL = "mp-subkey:erase";

export const AccountEraseFailure = {
  Failed: "account_erase_failed",
} as const;

export const eraseAccountSchema = z.object({ confirm: z.literal(true) });
export type EraseAccount = z.infer<typeof eraseAccountSchema>;

export const accountEraseAnswerSchema = z.union([
  z.object({ status: z.literal(AccountStatus.Ok) }),
  z.object({ status: z.literal(AccountStatus.Invalid) }),
  z.object({ status: z.literal(AccountStatus.StepUpRequired) }),
]);

export type EraseDeps = AccountDeps & {
  erasureHmac: (email: string) => Promise<string | null>;
};

export type AccountEraseResult = AccountActionOutcome & { cleared?: boolean };

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const erasureHmacHex = async (secret: string, email: string): Promise<string> => {
  const root = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const derived = await crypto.subtle.sign(
    "HMAC",
    root,
    new TextEncoder().encode(ERASE_SUBKEY_LABEL),
  );
  const key = await crypto.subtle.importKey(
    "raw",
    derived,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const message = [ERASE_HMAC_DOMAIN, normalizeEmail(email)].join(HMAC_SEPARATOR);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toHex(new Uint8Array(mac));
};

const generic = (cleared = false): AccountEraseResult => ({
  ok: false,
  reason: AccountActionReason.Generic,
  message: ACCOUNT_GENERIC_MESSAGE,
  cleared,
});

export const runEraseAccount = (
  deps: EraseDeps,
  caller: AccountCaller,
  token: string | null,
  _input: EraseAccount,
): Promise<AccountEraseResult> =>
  withFloor(
    deps,
    async () => {
      if (!token) return generic();
      const tokenHash = await deps.tokenHash(token);
      const secretProblem = deps.secretProblem();
      if (secretProblem) {
        deps.fail(secretProblem);
        return generic();
      }
      const { view, stale } = await runAccountSession(deps, token);
      if (!view.signedIn) return generic(stale);
      if (
        !(await withinLimits(
          deps,
          ERASE_SCOPE,
          caller,
          view.email,
          ERASE_PER_IP_HOUR,
          ERASE_PER_ACCOUNT_DAY,
        ))
      ) {
        return generic();
      }
      const accountKey = await deps.hmac(view.email);
      if (accountKey === "") return generic();
      if (
        !(await deps.allowed(`${ERASE_SCOPE}:day:${accountKey}`, ERASE_PER_ACCOUNT_DAY, ERASE_DAY))
      ) {
        return generic();
      }
      const hmac = await deps.erasureHmac(view.email);
      if (hmac === null) {
        deps.fail(AccountFailure.SecretMissing);
        return generic();
      }
      try {
        const parsed = accountEraseAnswerSchema.safeParse(
          await deps.rpc(ServiceRpc.CustomerAccountErase, {
            p_token_hash: tokenHash,
            p_email: view.email,
            p_email_hmac: hmac,
          }),
        );
        if (!parsed.success) return generic();
        if (parsed.data.status === AccountStatus.Ok) return { ok: true, cleared: true };
        if (parsed.data.status === AccountStatus.StepUpRequired) {
          return {
            ok: false,
            reason: AccountActionReason.StepUpRequired,
            message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
          };
        }
        return generic(true);
      } catch {
        deps.fail(AccountEraseFailure.Failed);
        return generic();
      }
    },
    ACCOUNT_MIN_MS,
  );
