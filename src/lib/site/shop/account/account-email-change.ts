import { z } from "zod";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  AccountFailure,
  GLOBAL_VERIFY_FAIL_KEY,
  HOUR,
  VERIFY_FAIL_GLOBAL_PER_HOUR,
  normalizeEmail,
  withFloor,
  withinLimits,
  type AccountCaller,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  ACCOUNT_CODE_DEFAULT_TTL_MINUTES,
  ACCOUNT_DEFAULT_EMAIL_LOCALE,
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_INVALID_MESSAGE,
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  AccountActionReason,
  AccountCodePurpose,
  AccountStatus,
  accountCodeAnswerSchema,
  accountCodeRequestMessage,
  accountRotateAnswerSchema,
  type AccountRotatingResult,
} from "@/lib/site/shop/account/account-types";

export const EmailChangeFailure = {
  RequestGlobalCap: "account_email_change_request_global_cap",
  RequestFailed: "account_email_change_request_failed",
  ConfirmFailed: "account_email_change_confirm_failed",
} as const;

const EMAIL_MAX = 254;
const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
const CODE_PATTERN = /^[0-9]{6}$/;

const SCOPE_REQUEST = "acct-ecreq";
const SCOPE_CONFIRM = "acct-eccon";
const REQUEST_GLOBAL_KEY = "acct-ecreq:all";
const REQUEST_GLOBAL_PER_HOUR = 300;
const REQUEST_PER_IP = 5;
const REQUEST_PER_SESSION = 5;
const CONFIRM_PER_IP = 30;
const CONFIRM_PER_SESSION = 20;

const newEmail = z.string().trim().email().max(EMAIL_MAX);

export const requestEmailChangeSchema = z.object({
  newEmail,
  locale: z.string().regex(LOCALE_PATTERN).optional(),
});
export type RequestEmailChange = z.infer<typeof requestEmailChangeSchema>;

export const confirmEmailChangeSchema = z.object({
  newEmail,
  code: z.string().trim().regex(CODE_PATTERN),
});
export type ConfirmEmailChange = z.infer<typeof confirmEmailChangeSchema>;

export type EmailChangeRequestOutcome =
  { ok: true; message: string } | { ok: false; reason: AccountActionReason; message: string };

const emailChangeRequestAnswerSchema = z.union([
  accountCodeAnswerSchema,
  z.object({
    status: z.literal(AccountStatus.StepUpRequired),
    ttlMinutes: z.number().int().positive(),
  }),
]);

const confirmAnswerSchema = z.union([
  z.object({ status: z.literal(AccountStatus.Invalid), capped: z.boolean().optional() }),
  accountRotateAnswerSchema,
]);

const generic = (): { ok: false; reason: AccountActionReason; message: string } => ({
  ok: false,
  reason: AccountActionReason.Generic,
  message: ACCOUNT_GENERIC_MESSAGE,
});

const stepUpRequired = (): { ok: false; reason: AccountActionReason; message: string } => ({
  ok: false,
  reason: AccountActionReason.StepUpRequired,
  message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
});

const sessionAllowed = async (
  deps: AccountDeps,
  scope: string,
  caller: AccountCaller,
  token: string,
  perIp: number,
  perSession: number,
) => withinLimits(deps, scope, caller, await deps.tokenHash(token), perIp, perSession);

export const runRequestEmailChange = (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
  input: RequestEmailChange,
): Promise<EmailChangeRequestOutcome> =>
  withFloor(deps, async () => {
    if (!token) return generic();
    const target = normalizeEmail(input.newEmail);
    let ttlMinutes = ACCOUNT_CODE_DEFAULT_TTL_MINUTES;
    const sent = () => ({ ok: true as const, message: accountCodeRequestMessage(ttlMinutes) });
    if (!(await deps.allowed(REQUEST_GLOBAL_KEY, REQUEST_GLOBAL_PER_HOUR, HOUR))) {
      deps.fail(EmailChangeFailure.RequestGlobalCap);
      return sent();
    }
    if (
      !(await sessionAllowed(
        deps,
        SCOPE_REQUEST,
        caller,
        token,
        REQUEST_PER_IP,
        REQUEST_PER_SESSION,
      ))
    ) {
      return sent();
    }
    const secretProblem = deps.secretProblem();
    if (secretProblem) {
      deps.fail(secretProblem);
      return sent();
    }
    const code = deps.newCode();
    const hash = await deps.codeHash(target, AccountCodePurpose.ChangeEmail, code);
    if (hash === null) {
      deps.fail(AccountFailure.SecretMissing);
      return sent();
    }
    try {
      const parsed = emailChangeRequestAnswerSchema.safeParse(
        await deps.rpc(ServiceRpc.CustomerEmailChangeRequest, {
          p_token_hash: await deps.tokenHash(token),
          p_new_email: target,
          p_code_hash: hash,
          p_locale: input.locale ?? ACCOUNT_DEFAULT_EMAIL_LOCALE,
          p_ip_hash: caller.ipBytea,
          p_code: code,
        }),
      );
      if (!parsed.success) return sent();
      ttlMinutes = parsed.data.ttlMinutes;
      if (parsed.data.status === AccountStatus.StepUpRequired) return stepUpRequired();
    } catch {
      deps.fail(EmailChangeFailure.RequestFailed);
    }
    return sent();
  });

export const runConfirmEmailChange = (
  deps: AccountDeps,
  caller: AccountCaller,
  token: string | null,
  input: ConfirmEmailChange,
): Promise<AccountRotatingResult> =>
  withFloor(deps, async () => {
    const invalid = {
      ok: false as const,
      reason: AccountActionReason.Generic,
      message: ACCOUNT_INVALID_MESSAGE,
    };
    if (!token) return invalid;
    if (
      !(await sessionAllowed(
        deps,
        SCOPE_CONFIRM,
        caller,
        token,
        CONFIRM_PER_IP,
        CONFIRM_PER_SESSION,
      ))
    ) {
      return invalid;
    }
    const secretProblem = deps.secretProblem();
    if (secretProblem) {
      deps.fail(secretProblem);
      return invalid;
    }
    const target = normalizeEmail(input.newEmail);
    const hash = await deps.codeHash(target, AccountCodePurpose.ChangeEmail, input.code);
    if (hash === null) {
      deps.fail(AccountFailure.SecretMissing);
      return invalid;
    }
    const next = deps.newToken();
    try {
      const parsed = confirmAnswerSchema.safeParse(
        await deps.rpc(ServiceRpc.CustomerEmailChangeConfirm, {
          p_token_hash: await deps.tokenHash(token),
          p_new_email: target,
          p_code_hash: hash,
          p_ip_hash: caller.ipBytea,
          p_new_token_hash: await deps.tokenHash(next),
        }),
      );
      if (!parsed.success) return invalid;
      if (parsed.data.status === AccountStatus.Ok) {
        return { ok: true as const, token: next, expiresAt: parsed.data.sessionExpiresAt };
      }
      if (parsed.data.status === AccountStatus.StepUpRequired) return stepUpRequired();
      if ("capped" in parsed.data && parsed.data.capped) {
        deps.fail(AccountFailure.VerifyGuarded);
      }
      if (!(await deps.allowed(GLOBAL_VERIFY_FAIL_KEY, VERIFY_FAIL_GLOBAL_PER_HOUR, HOUR))) {
        deps.fail(AccountFailure.VerifyGlobalCap);
      }
    } catch {
      deps.fail(EmailChangeFailure.ConfirmFailed);
    }
    return invalid;
  });
