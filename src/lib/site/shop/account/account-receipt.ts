import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  AccountReceiptFailure,
  AccountReceiptStatus,
  accountReceiptRefAnswerSchema,
  type AccountReceiptOutcome,
  type GetAccountReceipt,
} from "@/lib/site/shop/account/account-receipt-types";

const HOUR = "1 hour";
const SCOPE = "acct-receipt";
const PER_IP = 60;

export type AccountReceiptDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  tokenHash: (token: string) => Promise<string>;
  fail: (reason: string) => void;
  gateway: () => PaymentGateway | null;
};

const failure = (): AccountReceiptOutcome => ({ ok: false });

export const runGetAccountReceipt = async (
  deps: AccountReceiptDeps,
  ipHash: string,
  token: string | null,
  input: GetAccountReceipt,
): Promise<AccountReceiptOutcome> => {
  if (!token) return failure();
  if (!(await deps.allowed(`${SCOPE}:ip:${ipHash}`, PER_IP, HOUR))) {
    deps.fail(AccountReceiptFailure.RateLimited);
    return failure();
  }
  let paymentRef: string;
  try {
    const raw = await deps.rpc(ServiceRpc.CustomerOrderReceiptRef, {
      p_token_hash: await deps.tokenHash(token),
      p_number: input.number,
    });
    const parsed = accountReceiptRefAnswerSchema.safeParse(raw);
    if (!parsed.success || parsed.data.status !== AccountReceiptStatus.Ok) return failure();
    paymentRef = parsed.data.paymentRef;
  } catch {
    deps.fail(AccountReceiptFailure.LookupFailed);
    return failure();
  }
  const gateway = deps.gateway();
  if (!gateway) {
    deps.fail(AccountReceiptFailure.GatewayFailed);
    return failure();
  }
  try {
    const url = await gateway.retrieveReceiptUrl(paymentRef);
    return url ? { ok: true, url } : failure();
  } catch {
    deps.fail(AccountReceiptFailure.GatewayFailed);
    return failure();
  }
};
