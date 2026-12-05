import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_MIN_MS,
  AccountFailure,
  GLOBAL_VERIFY_FAIL_KEY,
  HOUR,
  VERIFY_FAIL_GLOBAL_PER_HOUR,
  enqueueAccountCode,
  normalizeEmail,
  runAccountSession,
  withFloor,
  withinLimits,
  type AccountCaller,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  PASSWORD_PEPPER_MIN_LENGTH,
  PasswordFailure,
  checkPasswordPolicy,
  type PasswordPepperProblem,
} from "@/lib/site/shop/account/account-password";
import {
  ACCOUNT_DEFAULT_EMAIL_LOCALE,
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_PASSWORD_COMMON_MESSAGE,
  ACCOUNT_PASSWORD_EMAIL_MESSAGE,
  ACCOUNT_PASSWORD_INVALID_MESSAGE,
  ACCOUNT_PASSWORD_TOO_LONG_MESSAGE,
  ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE,
  ACCOUNT_STEP_UP_INVALID_MESSAGE,
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  ACCOUNT_STEP_UP_SENT_MESSAGE,
  AccountActionReason,
  AccountCodePurpose,
  AccountCodeStatus,
  AccountPasswordIssue,
  AccountStatus,
  accountCodeAnswerSchema,
  accountPasswordSignInAnswerSchema,
  accountRotateAnswerSchema,
  accountStepUpAnswerSchema,
  type AccountActionOutcome,
  type AccountPasswordSignIn,
  type AccountPasswordSignInResult,
  type AccountRotatingResult,
  type AccountStepUpRequestOutcome,
  type RemoveCredential,
  type SetAccountPassword,
  type VerifyStepUp,
} from "@/lib/site/shop/account/account-types";

export const PASSWORD_MIN_MS = 1000;

export type CredentialDeps = AccountDeps & {
  pepperProblem: () => PasswordPepperProblem | null;
  preHash: (password: string) => Promise<string | null>;
};

export const pepperProblemOf = (pepper: string | undefined): PasswordPepperProblem | null => {
  if (!pepper) return PasswordFailure.PepperMissing;
  return pepper.length < PASSWORD_PEPPER_MIN_LENGTH ? PasswordFailure.PepperTooShort : null;
};

const SCOPE_PASSWORD = "acct-pw";
const SCOPE_SENSITIVE = "acct-sec";
const SCOPE_STEP_REQUEST = "acct-sreq";
const SCOPE_STEP_VERIFY = "acct-sver";
const PASSWORD_GLOBAL_KEY = "acct-pw:all";
const PASSWORD_BLOCK_PREFIX = "acct-pw:b48:";
const STEP_REQUEST_GLOBAL_KEY = "acct-sreq:all";
const PASSWORD_GLOBAL_PER_HOUR = 1500;
const PASSWORD_PER_BLOCK = 100;
const STEP_REQUEST_GLOBAL_PER_HOUR = 300;
const PASSWORD_PER_IP = 20;
const PASSWORD_PER_EMAIL = 10;
const SENSITIVE_PER_IP = 10;
const SENSITIVE_PER_SESSION = 10;
const STEP_REQUEST_PER_IP = 10;
const STEP_REQUEST_PER_SESSION = 5;
const STEP_VERIFY_PER_IP = 30;
const STEP_VERIFY_PER_SESSION = 20;

const POLICY_MESSAGES: Record<AccountPasswordIssue, string> = {
  [AccountPasswordIssue.TooShort]: ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE,
  [AccountPasswordIssue.TooLong]: ACCOUNT_PASSWORD_TOO_LONG_MESSAGE,
  [AccountPasswordIssue.Common]: ACCOUNT_PASSWORD_COMMON_MESSAGE,
  [AccountPasswordIssue.ContainsEmail]: ACCOUNT_PASSWORD_EMAIL_MESSAGE,
};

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

const sessionLimits = async (
  deps: AccountDeps,
  scope: string,
  caller: AccountCaller,
  token: string,
  perIp: number,
  perSession: number,
) => withinLimits(deps, scope, caller, await deps.tokenHash(token), perIp, perSession);

const hashPassword = async (deps: CredentialDeps, password: string): Promise<string | null> => {
  const problem = deps.pepperProblem();
  if (problem) {
    deps.fail(problem);
    return null;
  }
  const pre = await deps.preHash(password);
  if (pre === null) deps.fail(PasswordFailure.PepperMissing);
  return pre;
};

const hashWithinBudget = async (
  deps: CredentialDeps,
  caller: AccountCaller,
  password: string,
): Promise<string | null> => {
  if (
    caller.ipBlockHash &&
    !(await deps.allowed(`${PASSWORD_BLOCK_PREFIX}${caller.ipBlockHash}`, PASSWORD_PER_BLOCK, HOUR))
  ) {
    deps.fail(PasswordFailure.BlockBudget);
    return null;
  }
  if (!(await deps.allowed(PASSWORD_GLOBAL_KEY, PASSWORD_GLOBAL_PER_HOUR, HOUR))) {
    deps.fail(PasswordFailure.GlobalBudget);
    return null;
  }
  return hashPassword(deps, password);
};

const rotated = (raw: unknown, token: string): AccountRotatingResult => {
  const parsed = accountRotateAnswerSchema.safeParse(raw);
  if (!parsed.success) return generic();
  if (parsed.data.status === AccountStatus.Ok) {
    return { ok: true, token, expiresAt: parsed.data.sessionExpiresAt };
  }
  if (parsed.data.status === AccountStatus.StepUpRequired) return stepUpRequired();
  return generic();
};

export const runPasswordSignIn = (
  deps: CredentialDeps,
  caller: AccountCaller,
  input: AccountPasswordSignIn,
  previousToken: string | null = null,
): Promise<AccountPasswordSignInResult> =>
  withFloor(
    deps,
    async () => {
      const failure = { ok: false as const, message: ACCOUNT_PASSWORD_INVALID_MESSAGE };
      const email = normalizeEmail(input.email);
      if (
        !(await withinLimits(
          deps,
          SCOPE_PASSWORD,
          caller,
          email,
          PASSWORD_PER_IP,
          PASSWORD_PER_EMAIL,
        ))
      ) {
        return failure;
      }
      const pre = await hashWithinBudget(deps, caller, input.password);
      if (pre === null) return failure;
      const token = deps.newToken();
      try {
        const raw = await deps.rpc(ServiceRpc.CustomerPasswordSignIn, {
          p_email: email,
          p_pre: pre,
          p_token_hash: await deps.tokenHash(token),
          p_ua_label: caller.uaLabel,
          p_country: caller.country,
          p_prev_token_hash: previousToken ? await deps.tokenHash(previousToken) : null,
        });
        const parsed = accountPasswordSignInAnswerSchema.safeParse(raw);
        if (parsed.success && parsed.data.status === AccountStatus.Ok) {
          return { ok: true as const, token, expiresAt: parsed.data.sessionExpiresAt };
        }
      } catch {
        deps.fail(PasswordFailure.SignInFailed);
      }
      return failure;
    },
    PASSWORD_MIN_MS,
  );

export const runSetPassword = (
  deps: CredentialDeps,
  caller: AccountCaller,
  token: string | null,
  input: SetAccountPassword,
): Promise<AccountRotatingResult> =>
  withFloor(
    deps,
    async () => {
      if (!token) return generic();
      if (
        !(await sessionLimits(
          deps,
          SCOPE_SENSITIVE,
          caller,
          token,
          SENSITIVE_PER_IP,
          SENSITIVE_PER_SESSION,
        ))
      ) {
        return generic();
      }
      const { view } = await runAccountSession(deps, token);
      if (!view.signedIn) return generic();
      const issue = checkPasswordPolicy(input.newPassword, view.email);
      if (issue) {
        return { ok: false, reason: AccountActionReason.Policy, message: POLICY_MESSAGES[issue] };
      }
      const pre = await hashWithinBudget(deps, caller, input.newPassword);
      if (pre === null) return generic();
      const next = deps.newToken();
      try {
        return rotated(
          await deps.rpc(ServiceRpc.CustomerPasswordSet, {
            p_token_hash: await deps.tokenHash(token),
            p_pre: pre,
            p_new_token_hash: await deps.tokenHash(next),
          }),
          next,
        );
      } catch {
        deps.fail(PasswordFailure.SetFailed);
        return generic();
      }
    },
    PASSWORD_MIN_MS,
  );

export const runRemoveCredential = (
  deps: CredentialDeps,
  caller: AccountCaller,
  token: string | null,
  input: RemoveCredential,
): Promise<AccountRotatingResult> =>
  withFloor(deps, async () => {
    if (!token) return generic();
    if (
      !(await sessionLimits(
        deps,
        SCOPE_SENSITIVE,
        caller,
        token,
        SENSITIVE_PER_IP,
        SENSITIVE_PER_SESSION,
      ))
    ) {
      return generic();
    }
    const next = deps.newToken();
    try {
      return rotated(
        await deps.rpc(ServiceRpc.CustomerCredentialRemove, {
          p_token_hash: await deps.tokenHash(token),
          p_kind: input.kind,
          p_new_token_hash: await deps.tokenHash(next),
        }),
        next,
      );
    } catch {
      deps.fail(PasswordFailure.RemoveFailed);
      return generic();
    }
  });

export const runRequestStepUp = (
  deps: CredentialDeps,
  caller: AccountCaller,
  token: string | null,
): Promise<AccountStepUpRequestOutcome> =>
  withFloor(deps, async () => {
    const sent = { ok: true, message: ACCOUNT_STEP_UP_SENT_MESSAGE };
    const failure = { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
    if (!token) return failure;
    if (!(await deps.allowed(STEP_REQUEST_GLOBAL_KEY, STEP_REQUEST_GLOBAL_PER_HOUR, HOUR))) {
      deps.fail(PasswordFailure.StepUpRequestGlobalCap);
      return sent;
    }
    if (
      !(await sessionLimits(
        deps,
        SCOPE_STEP_REQUEST,
        caller,
        token,
        STEP_REQUEST_PER_IP,
        STEP_REQUEST_PER_SESSION,
      ))
    ) {
      return sent;
    }
    const secretProblem = deps.secretProblem();
    if (secretProblem) {
      deps.fail(secretProblem);
      return sent;
    }
    const { view } = await runAccountSession(deps, token);
    if (!view.signedIn) return failure;
    const code = deps.newCode();
    const hash = await deps.codeHash(view.email, AccountCodePurpose.StepUp, code);
    if (hash === null) {
      deps.fail(AccountFailure.SecretMissing);
      return sent;
    }
    try {
      const parsed = accountCodeAnswerSchema.safeParse(
        await deps.rpc(ServiceRpc.CustomerStepUpRequest, {
          p_token_hash: await deps.tokenHash(token),
          p_code_hash: hash,
          p_locale: view.locale ?? ACCOUNT_DEFAULT_EMAIL_LOCALE,
          p_ip_hash: caller.ipBytea,
        }),
      );
      if (parsed.success && parsed.data.status === AccountCodeStatus.Stored) {
        await enqueueAccountCode(deps, normalizeEmail(view.email), code, parsed.data);
      }
    } catch {
      deps.fail(PasswordFailure.StepUpRequestFailed);
    }
    return sent;
  });

const stepUpWithCode = async (
  deps: CredentialDeps,
  caller: AccountCaller,
  token: string,
  code: string,
): Promise<AccountActionOutcome> => {
  if (
    !(await sessionLimits(
      deps,
      SCOPE_STEP_VERIFY,
      caller,
      token,
      STEP_VERIFY_PER_IP,
      STEP_VERIFY_PER_SESSION,
    ))
  ) {
    return generic();
  }
  const secretProblem = deps.secretProblem();
  if (secretProblem) {
    deps.fail(secretProblem);
    return generic();
  }
  const { view } = await runAccountSession(deps, token);
  if (!view.signedIn) return generic();
  const hash = await deps.codeHash(view.email, AccountCodePurpose.StepUp, code);
  if (hash === null) {
    deps.fail(AccountFailure.SecretMissing);
    return generic();
  }
  try {
    const parsed = accountStepUpAnswerSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerStepUpVerifyCode, {
        p_token_hash: await deps.tokenHash(token),
        p_code_hash: hash,
        p_ip_hash: caller.ipBytea,
      }),
    );
    if (parsed.success && parsed.data.status === AccountStatus.Ok) return { ok: true };
    if (parsed.success && "capped" in parsed.data && parsed.data.capped) {
      deps.fail(AccountFailure.VerifyGuarded);
    }
    if (!(await deps.allowed(GLOBAL_VERIFY_FAIL_KEY, VERIFY_FAIL_GLOBAL_PER_HOUR, HOUR))) {
      deps.fail(AccountFailure.VerifyGlobalCap);
    }
  } catch {
    deps.fail(PasswordFailure.StepUpVerifyFailed);
  }
  return generic();
};

const stepUpWithPassword = async (
  deps: CredentialDeps,
  caller: AccountCaller,
  token: string,
  password: string,
): Promise<AccountActionOutcome> => {
  if (
    !(await sessionLimits(
      deps,
      SCOPE_SENSITIVE,
      caller,
      token,
      SENSITIVE_PER_IP,
      SENSITIVE_PER_SESSION,
    ))
  ) {
    return generic();
  }
  const pre = await hashWithinBudget(deps, caller, password);
  if (pre === null) return generic();
  try {
    const parsed = accountStepUpAnswerSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerStepUpVerifyPassword, {
        p_token_hash: await deps.tokenHash(token),
        p_pre: pre,
      }),
    );
    if (parsed.success && parsed.data.status === AccountStatus.Ok) return { ok: true };
  } catch {
    deps.fail(PasswordFailure.StepUpVerifyFailed);
  }
  return generic();
};

export const runVerifyStepUp = (
  deps: CredentialDeps,
  caller: AccountCaller,
  token: string | null,
  input: VerifyStepUp,
): Promise<AccountActionOutcome> =>
  withFloor(
    deps,
    async () => {
      const outcome = !token
        ? generic()
        : "code" in input
          ? await stepUpWithCode(deps, caller, token, input.code)
          : await stepUpWithPassword(deps, caller, token, input.password);
      return outcome.ok ? outcome : { ...outcome, message: ACCOUNT_STEP_UP_INVALID_MESSAGE };
    },
    "code" in input ? ACCOUNT_MIN_MS : PASSWORD_MIN_MS,
  );
