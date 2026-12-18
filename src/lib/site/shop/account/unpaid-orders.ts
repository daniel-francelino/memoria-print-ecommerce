import { withOrderImages } from "@/lib/site/shop/account/account-order-images";
import type { ShowcaseSite } from "@/lib/site/shop/showcase-join";
import type { ServiceRpcArgs, ServiceRpcName } from "@/lib/shared/supabase/service.server";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_ORDER_NOT_FOUND_MESSAGE,
  ACCOUNT_ORDERS_ERROR_MESSAGE,
} from "@/lib/site/shop/account/account-orders-types";
import {
  UnpaidAnswerStatus,
  UnpaidOrdersFailure,
  checkoutStatusAnswerSchema,
  unpaidOrderAnswerSchema,
  unpaidOrdersAnswerSchema,
  type CheckoutStatusInput,
  type CheckoutStatusOutcome,
  type GetUnpaidOrder,
  type ListUnpaidOrders,
  type UnpaidOrderOutcome,
  type UnpaidOrdersOutcome,
} from "@/lib/site/shop/account/unpaid-orders-types";
import { normalizeOrderCode } from "@/lib/site/shop/order-code";

const HOUR = "1 hour";
const MINUTE = "1 minute";
const SCOPE_READ = "unpaid-ord";
const SCOPE_POLL = "checkout-poll";
const READ_PER_IP = 240;
const POLL_PER_IP = 90;

export type UnpaidOrdersDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  tokenHash: (token: string) => Promise<string>;
  fail: (reason: string) => void;
  site?: () => Promise<ShowcaseSite | null>;
};

const listFailure = (): UnpaidOrdersOutcome => ({
  ok: false,
  message: ACCOUNT_ORDERS_ERROR_MESSAGE,
});
const orderFailure = (): UnpaidOrderOutcome => ({
  ok: false,
  notFound: false,
  message: ACCOUNT_ORDERS_ERROR_MESSAGE,
});

const withinLimit = async (
  deps: UnpaidOrdersDeps,
  scope: string,
  ipHash: string,
  limit: number,
  window: string,
) => {
  if (await deps.allowed(`${scope}:ip:${ipHash}`, limit, window)) return true;
  deps.fail(UnpaidOrdersFailure.RateLimited);
  return false;
};

export const runListUnpaidOrders = async (
  deps: UnpaidOrdersDeps,
  ipHash: string,
  token: string | null,
  input: ListUnpaidOrders,
): Promise<UnpaidOrdersOutcome> => {
  if (!token) return listFailure();
  if (!(await withinLimit(deps, SCOPE_READ, ipHash, READ_PER_IP, HOUR))) return listFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerUnpaidOrdersList, {
      p_session_hash: await deps.tokenHash(token),
      p_limit: input.limit,
    });
    const parsed = unpaidOrdersAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== UnpaidAnswerStatus.Ok) return listFailure();
    const site = deps.site ? await deps.site() : null;
    return {
      ok: true,
      items: parsed.data.items.map((item) => ({
        ...item,
        items: withOrderImages(item.items, site),
      })),
    };
  } catch {
    deps.fail(UnpaidOrdersFailure.ListFailed);
    return listFailure();
  }
};

export const runGetUnpaidOrder = async (
  deps: UnpaidOrdersDeps,
  ipHash: string,
  token: string | null,
  input: GetUnpaidOrder,
): Promise<UnpaidOrderOutcome> => {
  if (!token) return orderFailure();
  const code = normalizeOrderCode(input.code);
  if (!code) return { ok: false, notFound: true, message: ACCOUNT_ORDER_NOT_FOUND_MESSAGE };
  if (!(await withinLimit(deps, SCOPE_READ, ipHash, READ_PER_IP, HOUR))) return orderFailure();
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerUnpaidOrderGet, {
      p_session_hash: await deps.tokenHash(token),
      p_code: code,
    });
    const parsed = unpaidOrderAnswerSchema.safeParse(raw);
    if (!parsed.success) return orderFailure();
    if (parsed.data.status === UnpaidAnswerStatus.Ok) {
      const site = deps.site ? await deps.site() : null;
      const { order } = parsed.data;
      return { ok: true, order: { ...order, lines: withOrderImages(order.lines, site) } };
    }
    if (parsed.data.status === UnpaidAnswerStatus.Paid) {
      return { ok: false, paidCode: parsed.data.publicCode };
    }
    if (parsed.data.status === UnpaidAnswerStatus.NotFound) {
      return { ok: false, notFound: true, message: ACCOUNT_ORDER_NOT_FOUND_MESSAGE };
    }
    return orderFailure();
  } catch {
    deps.fail(UnpaidOrdersFailure.GetFailed);
    return orderFailure();
  }
};

export const runCheckoutStatus = async (
  deps: UnpaidOrdersDeps,
  ipHash: string,
  token: string | null,
  input: CheckoutStatusInput,
): Promise<CheckoutStatusOutcome> => {
  if (!token) return { ok: false };
  if (!(await withinLimit(deps, SCOPE_POLL, ipHash, POLL_PER_IP, MINUTE))) return { ok: false };
  try {
    const raw = await deps.rpc(ServiceRpc.ShopCheckoutStatus, {
      p_session_hash: await deps.tokenHash(token),
      p_checkout: input.checkoutId,
    });
    const parsed = checkoutStatusAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== UnpaidAnswerStatus.Ok) return { ok: false };
    return { ok: true, checkoutId: parsed.data.checkoutId, phase: parsed.data.phase };
  } catch {
    deps.fail(UnpaidOrdersFailure.StatusFailed);
    return { ok: false };
  }
};
