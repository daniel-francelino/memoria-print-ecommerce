import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { withOrderImages } from "@/lib/site/shop/account/account-order-images";
import type { ShowcaseSite } from "@/lib/site/shop/showcase-join";
import {
  ACCOUNT_ORDER_NOT_FOUND_MESSAGE,
  ACCOUNT_ORDERS_ERROR_MESSAGE,
  ACCOUNT_PREFERENCES_CONFLICT_MESSAGE,
  ACCOUNT_PREFERENCES_ERROR_MESSAGE,
  AccountOrdersFailure,
  AccountOrdersStatus,
  AccountOrderStatus,
  AccountPreferencesStatus,
  accountOrderAnswerSchema,
  accountOrdersAnswerSchema,
  accountCurrencyAnswerSchema,
  accountPreferencesAnswerSchema,
  type AccountOrderOutcome,
  type AccountOrdersOutcome,
  type AccountCurrencyOutcome,
  type AccountPreferencesOutcome,
  type GetAccountOrder,
  type ListAccountOrders,
  type UpdateAccountCurrency,
  type UpdateAccountPreferences,
} from "@/lib/site/shop/account/account-orders-types";

const HOUR = "1 hour";
const SCOPE_READ = "acct-ord";
const SCOPE_PREFERENCES = "acct-pref";
const READ_PER_IP = 240;
const PREFERENCES_PER_IP = 20;

export type AccountOrdersDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  tokenHash: (token: string) => Promise<string>;
  fail: (reason: string) => void;
  site?: () => Promise<ShowcaseSite | null>;
};

const listFailure = (): AccountOrdersOutcome => ({
  ok: false,
  message: ACCOUNT_ORDERS_ERROR_MESSAGE,
});

const orderFailure = (): AccountOrderOutcome => ({
  ok: false,
  notFound: false,
  message: ACCOUNT_ORDERS_ERROR_MESSAGE,
});

const preferencesFailure = (): AccountPreferencesOutcome => ({
  ok: false,
  conflict: false,
  message: ACCOUNT_PREFERENCES_ERROR_MESSAGE,
});

const withinReadLimit = async (deps: AccountOrdersDeps, ipHash: string) => {
  if (await deps.allowed(`${SCOPE_READ}:ip:${ipHash}`, READ_PER_IP, HOUR)) return true;
  deps.fail(AccountOrdersFailure.RateLimited);
  return false;
};

export const runListAccountOrders = async (
  deps: AccountOrdersDeps,
  ipHash: string,
  token: string | null,
  input: ListAccountOrders,
): Promise<AccountOrdersOutcome> => {
  if (!token) return listFailure();
  if (!(await withinReadLimit(deps, ipHash))) return listFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerOrdersList, {
      p_token_hash: await deps.tokenHash(token),
      p_cursor: input.cursor,
      p_limit: input.limit,
    });
    const parsed = accountOrdersAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountOrdersStatus.Ok) return listFailure();
    const site = deps.site ? await deps.site() : null;
    return {
      ok: true,
      items: parsed.data.items.map((item) => ({
        ...item,
        items: withOrderImages(item.items, site),
      })),
      next: parsed.data.next,
    };
  } catch {
    deps.fail(AccountOrdersFailure.ListFailed);
    return listFailure();
  }
};

export const runGetAccountOrder = async (
  deps: AccountOrdersDeps,
  ipHash: string,
  token: string | null,
  input: GetAccountOrder,
): Promise<AccountOrderOutcome> => {
  if (!token) return orderFailure();
  if (!(await withinReadLimit(deps, ipHash))) return orderFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerOrderGet, {
      p_token_hash: await deps.tokenHash(token),
      p_number: input.number,
    });
    const parsed = accountOrderAnswerSchema.safeParse(raw);
    if (!parsed.success) return orderFailure();
    if (parsed.data.status === AccountOrderStatus.NotFound) {
      return { ok: false, notFound: true, message: ACCOUNT_ORDER_NOT_FOUND_MESSAGE };
    }
    if (parsed.data.status !== AccountOrderStatus.Ok) return orderFailure();
    const site = deps.site ? await deps.site() : null;
    const { order } = parsed.data;
    return { ok: true, order: { ...order, lines: withOrderImages(order.lines, site) } };
  } catch {
    deps.fail(AccountOrdersFailure.GetFailed);
    return orderFailure();
  }
};

export const runUpdateAccountPreferences = async (
  deps: AccountOrdersDeps,
  ipHash: string,
  token: string | null,
  input: UpdateAccountPreferences,
): Promise<AccountPreferencesOutcome> => {
  if (!token) return preferencesFailure();
  if (!(await deps.allowed(`${SCOPE_PREFERENCES}:ip:${ipHash}`, PREFERENCES_PER_IP, HOUR))) {
    deps.fail(AccountOrdersFailure.RateLimited);
    return preferencesFailure();
  }
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAccountPreferencesSet, {
      p_token_hash: await deps.tokenHash(token),
      p_locale: input.locale,
      p_version: input.version,
    });
    const parsed = accountPreferencesAnswerSchema.safeParse(raw);
    if (!parsed.success) return preferencesFailure();
    if (parsed.data.status === AccountPreferencesStatus.Ok) {
      return { ok: true, version: parsed.data.version };
    }
    if (parsed.data.status === AccountPreferencesStatus.Conflict) {
      return { ok: false, conflict: true, message: ACCOUNT_PREFERENCES_CONFLICT_MESSAGE };
    }
    return preferencesFailure();
  } catch {
    deps.fail(AccountOrdersFailure.PreferencesFailed);
    return preferencesFailure();
  }
};

export const runUpdateAccountCurrency = async (
  deps: AccountOrdersDeps,
  ipHash: string,
  token: string | null,
  input: UpdateAccountCurrency,
): Promise<AccountCurrencyOutcome> => {
  if (!token) return { ok: false };
  if (!(await deps.allowed(`${SCOPE_PREFERENCES}:ip:${ipHash}`, PREFERENCES_PER_IP, HOUR))) {
    deps.fail(AccountOrdersFailure.RateLimited);
    return { ok: false };
  }
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerAccountCurrencySet, {
      p_token_hash: await deps.tokenHash(token),
      p_currency: input.currency,
    });
    const parsed = accountCurrencyAnswerSchema.safeParse(raw);
    return { ok: parsed.success && parsed.data.status === AccountPreferencesStatus.Ok };
  } catch {
    deps.fail(AccountOrdersFailure.PreferencesFailed);
    return { ok: false };
  }
};
