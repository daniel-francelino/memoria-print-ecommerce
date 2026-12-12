import { composeRecipientName } from "@/lib/shared/address/recipient-rules";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";
import {
  ACCOUNT_ADDRESSES_CONFLICT_MESSAGE,
  ACCOUNT_ADDRESSES_ERROR_MESSAGE,
  ACCOUNT_ADDRESSES_GONE_MESSAGE,
  ACCOUNT_ADDRESSES_LIMIT_MESSAGE,
  ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE,
  AccountAddressFailureKind,
  AccountAddressesFailure,
  AccountAddressesStatus,
  addressDeleteAnswerSchema,
  addressItemAnswerSchema,
  addressSetDefaultAnswerSchema,
  addressListAnswerSchema,
  type AccountAddressDeleteOutcome,
  type AccountAddressInput,
  type AccountAddressSaveOutcome,
  type AccountAddressSetDefaultOutcome,
  type AccountAddressesOutcome,
  type DeleteAccountAddress,
  type SetDefaultAccountAddress,
  type UpdateAccountAddress,
} from "@/lib/site/shop/account/account-addresses-types";

const HOUR = "1 hour";
const SCOPE_READ = "acct-addr";
const SCOPE_WRITE = "acct-addr-set";
const READ_PER_IP = 240;
const WRITE_PER_IP = 60;

export type AccountAddressesDeps = AccountOrdersDeps;

const listFailure = (): AccountAddressesOutcome => ({
  ok: false,
  message: ACCOUNT_ADDRESSES_ERROR_MESSAGE,
});

const saveFailure = (
  kind: AccountAddressFailureKind = AccountAddressFailureKind.Generic,
  message: string = ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE,
): AccountAddressSaveOutcome => ({ ok: false, kind, message });

const deleteFailure = (): AccountAddressDeleteOutcome => ({
  ok: false,
  message: ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE,
});

const withinLimit = async (
  deps: AccountAddressesDeps,
  scope: string,
  perIp: number,
  ipHash: string,
) => {
  if (await deps.allowed(`${scope}:ip:${ipHash}`, perIp, HOUR)) return true;
  deps.fail(AccountAddressesFailure.RateLimited);
  return false;
};

export const addressPayload = (address: AccountAddressInput) => ({
  label: address.label,
  name: composeRecipientName(address),
  firstName: address.firstName,
  lastName: address.lastName,
  line1: address.line1,
  line2: address.line2,
  city: address.city,
  region: address.region,
  postalCode: address.postalCode,
  country: address.country,
});

const saveOutcomeOf = (raw: unknown): AccountAddressSaveOutcome => {
  const parsed = addressItemAnswerSchema.safeParse(raw);
  if (!parsed.success) return saveFailure();
  if (parsed.data.status === AccountAddressesStatus.Ok && "item" in parsed.data) {
    return { ok: true, item: parsed.data.item };
  }
  if (parsed.data.status === AccountAddressesStatus.Limit) {
    return saveFailure(AccountAddressFailureKind.Limit, ACCOUNT_ADDRESSES_LIMIT_MESSAGE);
  }
  if (parsed.data.status === AccountAddressesStatus.Conflict) {
    return saveFailure(AccountAddressFailureKind.Conflict, ACCOUNT_ADDRESSES_CONFLICT_MESSAGE);
  }
  if (parsed.data.status === AccountAddressesStatus.NotFound) {
    return saveFailure(AccountAddressFailureKind.Gone, ACCOUNT_ADDRESSES_GONE_MESSAGE);
  }
  return saveFailure();
};

export const runListAccountAddresses = async (
  deps: AccountAddressesDeps,
  ipHash: string,
  token: string | null,
): Promise<AccountAddressesOutcome> => {
  if (!token) return listFailure();
  if (!(await withinLimit(deps, SCOPE_READ, READ_PER_IP, ipHash))) return listFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAddressesList, {
      p_token_hash: await deps.tokenHash(token),
    });
    const parsed = addressListAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountAddressesStatus.Ok) return listFailure();
    return { ok: true, items: parsed.data.items };
  } catch {
    deps.fail(AccountAddressesFailure.ListFailed);
    return listFailure();
  }
};

export const runCreateAccountAddress = async (
  deps: AccountAddressesDeps,
  ipHash: string,
  token: string | null,
  input: AccountAddressInput,
): Promise<AccountAddressSaveOutcome> => {
  if (!token) return saveFailure();
  if (!(await withinLimit(deps, SCOPE_WRITE, WRITE_PER_IP, ipHash))) return saveFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAddressesCreate, {
      p_token_hash: await deps.tokenHash(token),
      p_address: addressPayload(input),
    });
    return saveOutcomeOf(raw);
  } catch {
    deps.fail(AccountAddressesFailure.CreateFailed);
    return saveFailure();
  }
};

export const runUpdateAccountAddress = async (
  deps: AccountAddressesDeps,
  ipHash: string,
  token: string | null,
  input: UpdateAccountAddress,
): Promise<AccountAddressSaveOutcome> => {
  if (!token) return saveFailure();
  if (!(await withinLimit(deps, SCOPE_WRITE, WRITE_PER_IP, ipHash))) return saveFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAddressesUpdate, {
      p_token_hash: await deps.tokenHash(token),
      p_id: input.id,
      p_version: input.version,
      p_address: addressPayload(input.address),
    });
    return saveOutcomeOf(raw);
  } catch {
    deps.fail(AccountAddressesFailure.UpdateFailed);
    return saveFailure();
  }
};

export const runDeleteAccountAddress = async (
  deps: AccountAddressesDeps,
  ipHash: string,
  token: string | null,
  input: DeleteAccountAddress,
): Promise<AccountAddressDeleteOutcome> => {
  if (!token) return deleteFailure();
  if (!(await withinLimit(deps, SCOPE_WRITE, WRITE_PER_IP, ipHash))) return deleteFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAddressesDelete, {
      p_token_hash: await deps.tokenHash(token),
      p_id: input.id,
    });
    const parsed = addressDeleteAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountAddressesStatus.Ok) {
      return deleteFailure();
    }
    return { ok: true };
  } catch {
    deps.fail(AccountAddressesFailure.DeleteFailed);
    return deleteFailure();
  }
};

export const runSetDefaultAccountAddress = async (
  deps: AccountAddressesDeps,
  ipHash: string,
  token: string | null,
  input: SetDefaultAccountAddress,
): Promise<AccountAddressSetDefaultOutcome> => {
  if (!token) return deleteFailure();
  if (!(await withinLimit(deps, SCOPE_WRITE, WRITE_PER_IP, ipHash))) return deleteFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAddressSetDefault, {
      p_token_hash: await deps.tokenHash(token),
      p_id: input.id,
    });
    const parsed = addressSetDefaultAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountAddressesStatus.Ok) {
      return deleteFailure();
    }
    return { ok: true };
  } catch {
    deps.fail(AccountAddressesFailure.SetDefaultFailed);
    return deleteFailure();
  }
};
