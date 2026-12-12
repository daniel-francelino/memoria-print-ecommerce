import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";
import {
  ACCOUNT_PROFILE_CONFLICT_MESSAGE,
  ACCOUNT_PROFILE_INVALID_MESSAGE,
  ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
  AccountProfileFailure,
  AccountProfileFailureKind,
  AccountProfileStatus,
  accountProfileAnswerSchema,
  type AccountProfileInput,
  type AccountProfileOutcome,
} from "@/lib/site/shop/account/account-profile-types";

const HOUR = "1 hour";
const SCOPE_WRITE = "acct-profile-set";
const WRITE_PER_IP = 60;

export type AccountProfileDeps = AccountOrdersDeps;

const failure = (
  kind: AccountProfileFailureKind = AccountProfileFailureKind.Generic,
  message: string = ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
): AccountProfileOutcome => ({ ok: false, kind, message });

export const profilePayload = (input: AccountProfileInput) => ({
  firstName: input.firstName,
  lastName: input.lastName,
  phone: input.phone,
  phoneCountry: input.phoneCountry,
});

const outcomeOf = (raw: unknown): AccountProfileOutcome => {
  const parsed = accountProfileAnswerSchema.safeParse(raw);
  if (!parsed.success) return failure();
  if (parsed.data.status === AccountProfileStatus.Ok) {
    const { version, firstName, lastName, phone, phoneCountry } = parsed.data;
    return { ok: true, version, profile: { firstName, lastName, phone, phoneCountry } };
  }
  if (parsed.data.status === AccountProfileStatus.Conflict) {
    const conflict = failure(AccountProfileFailureKind.Conflict, ACCOUNT_PROFILE_CONFLICT_MESSAGE);
    return parsed.data.version === undefined
      ? conflict
      : { ...conflict, version: parsed.data.version };
  }
  if (parsed.data.status === AccountProfileStatus.Invalid) {
    return failure(AccountProfileFailureKind.Invalid, ACCOUNT_PROFILE_INVALID_MESSAGE);
  }
  return failure();
};

export const runSaveAccountProfile = async (
  deps: AccountProfileDeps,
  ipHash: string,
  token: string | null,
  input: AccountProfileInput,
): Promise<AccountProfileOutcome> => {
  if (!token) return failure();
  if (!(await deps.allowed(`${SCOPE_WRITE}:ip:${ipHash}`, WRITE_PER_IP, HOUR))) {
    deps.fail(AccountProfileFailure.RateLimited);
    return failure();
  }
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerProfileSet, {
      p_token_hash: await deps.tokenHash(token),
      p_version: input.version,
      p_profile: profilePayload(input),
    });
    return outcomeOf(raw);
  } catch {
    deps.fail(AccountProfileFailure.SaveFailed);
    return failure();
  }
};
