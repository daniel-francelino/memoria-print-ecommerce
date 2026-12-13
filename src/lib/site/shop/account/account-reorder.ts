import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";
import {
  ACCOUNT_REORDER_CLOSED_MESSAGE,
  ACCOUNT_REORDER_EMPTY_MESSAGE,
  ACCOUNT_REORDER_ERROR_MESSAGE,
  ACCOUNT_REORDER_NOT_FOUND_MESSAGE,
  AccountReorderFailure,
  AccountReorderStatus,
  ReorderFailureKind,
  ReorderLineStatus,
  reorderLinesAnswerSchema,
  type AccountReorderOutcome,
  type ReorderAccountOrder,
  type ReorderAddResult,
  type ReorderLineResult,
} from "@/lib/site/shop/account/account-reorder-types";

const HOUR = "1 hour";
const SCOPE_REORDER = "acct-reorder";
const REORDER_PER_IP = 30;

const UNAVAILABLE_CODES = ["item_unavailable"];
const LIMIT_CODES = ["cart_too_many_lines", "cart_quantity_too_large", "cart_quantity_invalid"];
const CLOSED_CODES = ["market_not_open", "store_paused"];

export type AccountReorderDeps = AccountOrdersDeps & {
  cartMarket: () => Promise<string | null>;
  defaultMarket: () => Promise<string | null>;
  isOpenMarket: (marketId: string) => Promise<boolean>;
  addLine: (marketId: string, variantId: string, quantity: number) => Promise<ReorderAddResult>;
};

const failure = (
  kind: ReorderFailureKind,
  message = ACCOUNT_REORDER_ERROR_MESSAGE,
): AccountReorderOutcome => ({ ok: false, kind, message });

const matches = (message: string, codes: string[]) =>
  message !== "" && codes.some((code) => message === dbErrorMessage(code, ""));

export const reorderLineStatus = (message: string): ReorderLineStatus => {
  if (matches(message, UNAVAILABLE_CODES)) return ReorderLineStatus.Unavailable;
  if (matches(message, LIMIT_CODES)) return ReorderLineStatus.Limit;
  if (matches(message, CLOSED_CODES)) return ReorderLineStatus.Closed;
  return ReorderLineStatus.Failed;
};

export const pickReorderMarket = (
  cartMarket: string | null,
  order: { marketId: string; marketOpen: boolean },
  defaultMarket: string | null,
  selectedMarket: string | null = null,
): string | null => {
  if (cartMarket) return cartMarket;
  if (selectedMarket) return selectedMarket;
  if (order.marketOpen) return order.marketId;
  return defaultMarket;
};

const safely = async <T>(read: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await read();
  } catch {
    return fallback;
  }
};

export const runReorderAccountOrder = async (
  deps: AccountReorderDeps,
  ipHash: string,
  token: string | null,
  input: ReorderAccountOrder,
): Promise<AccountReorderOutcome> => {
  if (!token) return failure(ReorderFailureKind.Failed);
  if (!(await deps.allowed(`${SCOPE_REORDER}:ip:${ipHash}`, REORDER_PER_IP, HOUR))) {
    deps.fail(AccountReorderFailure.RateLimited);
    return failure(ReorderFailureKind.Failed);
  }
  let answer;
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerOrderReorderLines, {
      p_token_hash: await deps.tokenHash(token),
      p_number: input.number,
    });
    answer = reorderLinesAnswerSchema.safeParse(raw);
  } catch {
    deps.fail(AccountReorderFailure.LinesFailed);
    return failure(ReorderFailureKind.Failed);
  }
  if (!answer.success) return failure(ReorderFailureKind.Failed);
  if (answer.data.status === AccountReorderStatus.NotFound) {
    return failure(ReorderFailureKind.NotFound, ACCOUNT_REORDER_NOT_FOUND_MESSAGE);
  }
  if (answer.data.status !== AccountReorderStatus.Ok) return failure(ReorderFailureKind.Failed);
  const order = answer.data;
  if (order.lines.length === 0) {
    return failure(ReorderFailureKind.Empty, ACCOUNT_REORDER_EMPTY_MESSAGE);
  }

  let cartMarket: string | null;
  try {
    cartMarket = await deps.cartMarket();
  } catch {
    deps.fail(AccountReorderFailure.MarketFailed);
    return failure(ReorderFailureKind.Failed);
  }
  const requested = input.marketId;
  const selected =
    !cartMarket && requested && (await safely(() => deps.isOpenMarket(requested), false))
      ? requested
      : null;
  const fallback =
    cartMarket || selected || order.marketOpen ? null : await safely(deps.defaultMarket, null);
  const marketId = pickReorderMarket(cartMarket, order, fallback, selected);
  if (!marketId) return failure(ReorderFailureKind.MarketClosed, ACCOUNT_REORDER_CLOSED_MESSAGE);

  const results: ReorderLineResult[] = [];
  for (const line of order.lines) {
    let status: ReorderLineStatus = ReorderLineStatus.Failed;
    try {
      const added = await deps.addLine(marketId, line.variantId, line.quantity);
      status = added.ok ? ReorderLineStatus.Added : reorderLineStatus(added.message);
    } catch {
      deps.fail(AccountReorderFailure.AddFailed);
    }
    results.push({ name: line.name, status });
  }
  if (results.every((entry) => entry.status === ReorderLineStatus.Closed)) {
    return failure(ReorderFailureKind.MarketClosed, ACCOUNT_REORDER_CLOSED_MESSAGE);
  }
  return {
    ok: true,
    added: results.filter((entry) => entry.status === ReorderLineStatus.Added).length,
    results,
  };
};
