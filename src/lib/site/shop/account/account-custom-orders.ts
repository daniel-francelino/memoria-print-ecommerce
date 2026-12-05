import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";
import {
  ACCOUNT_CUSTOM_ORDERS_ERROR_MESSAGE,
  AccountCustomOrdersFailure,
  AccountCustomOrdersStatus,
  accountCustomOrdersAnswerSchema,
  type AccountCustomOrdersOutcome,
} from "@/lib/site/shop/account/account-custom-orders-types";

const HOUR = "1 hour";
const SCOPE_READ = "acct-cust-ord";
const READ_PER_IP = 120;

const failure = (): AccountCustomOrdersOutcome => ({
  ok: false,
  message: ACCOUNT_CUSTOM_ORDERS_ERROR_MESSAGE,
});

export const runListAccountCustomOrders = async (
  deps: AccountOrdersDeps,
  ipHash: string,
  token: string | null,
): Promise<AccountCustomOrdersOutcome> => {
  if (!token) return failure();
  if (!(await deps.allowed(`${SCOPE_READ}:ip:${ipHash}`, READ_PER_IP, HOUR))) {
    deps.fail(AccountCustomOrdersFailure.RateLimited);
    return failure();
  }
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerCustomOrdersList, {
      p_token_hash: await deps.tokenHash(token),
    });
    const parsed = accountCustomOrdersAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountCustomOrdersStatus.Ok) return failure();
    return { ok: true, items: parsed.data.items };
  } catch {
    deps.fail(AccountCustomOrdersFailure.ListFailed);
    return failure();
  }
};
