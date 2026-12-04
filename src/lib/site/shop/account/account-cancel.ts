import { executeGatewayRefund, type RefundRpc } from "@/lib/shared/jobs/refund-execute";
import { PaymentRefundState } from "@/lib/shared/payments/records";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import {
  ServiceRpc,
  ServiceRpcError,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  AccountCancelFailure,
  AccountCancelKind,
  AccountCancelRefundState,
  AccountCancelStatus,
  accountCancelPrepareSchema,
  accountCancelStateSchema,
  type AccountCancelOutcome,
  type AccountCancelStateOutcome,
  type CancelAccountOrder,
} from "@/lib/site/shop/account/account-cancel-types";

const HOUR = "1 hour";
const SCOPE_STATE = "acct-cancel-state";
const SCOPE_CANCEL = "acct-cancel";
const STATE_PER_IP = 240;
const CANCEL_PER_IP = 10;
const CANCEL_REASON = "customer_cancel";
const DEADLOCK_SQLSTATE = "40P01";
const DEADLOCK_RETRIES = 2;

export type AccountCancelDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  tokenHash: (token: string) => Promise<string>;
  fail: (reason: string) => void;
  gateway: () => PaymentGateway | null;
  now: () => Date;
};

const isDeadlock = (error: unknown): boolean =>
  error instanceof ServiceRpcError && error.pgCode === DEADLOCK_SQLSTATE;

const withDeadlockRetry = async (run: () => Promise<unknown>): Promise<unknown> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error) || attempt >= DEADLOCK_RETRIES) throw error;
    }
  }
};

const NO_STATE: AccountCancelStateOutcome = {
  eligible: false,
  refundState: AccountCancelRefundState.None,
};

const outcome = (kind: AccountCancelKind): AccountCancelOutcome => ({ kind });

export const runGetAccountCancelState = async (
  deps: AccountCancelDeps,
  ipHash: string,
  token: string | null,
  input: CancelAccountOrder,
): Promise<AccountCancelStateOutcome> => {
  if (!token) return NO_STATE;
  if (!(await deps.allowed(`${SCOPE_STATE}:ip:${ipHash}`, STATE_PER_IP, HOUR))) {
    deps.fail(AccountCancelFailure.RateLimited);
    return NO_STATE;
  }
  try {
    const parsed = accountCancelStateSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerOrderCancelState, {
        p_token_hash: await deps.tokenHash(token),
        p_number: input.number,
      }),
    );
    if (!parsed.success) {
      deps.fail(AccountCancelFailure.StateInvalid);
      return NO_STATE;
    }
    return { eligible: parsed.data.eligible, refundState: parsed.data.refund_state };
  } catch {
    deps.fail(AccountCancelFailure.StateFailed);
    return NO_STATE;
  }
};

export const runCancelAccountOrder = async (
  deps: AccountCancelDeps,
  ipHash: string,
  token: string | null,
  input: CancelAccountOrder,
): Promise<AccountCancelOutcome> => {
  if (!token) return outcome(AccountCancelKind.NotEligible);
  if (!(await deps.allowed(`${SCOPE_CANCEL}:ip:${ipHash}`, CANCEL_PER_IP, HOUR))) {
    deps.fail(AccountCancelFailure.RateLimited);
    return outcome(AccountCancelKind.Failed);
  }
  const tokenHash = await deps.tokenHash(token);
  const args = { p_token_hash: tokenHash, p_number: input.number };

  let eligible: boolean;
  try {
    const state = accountCancelStateSchema.safeParse(
      await deps.rpc(ServiceRpc.CustomerOrderCancelState, args),
    );
    eligible = state.success && state.data.eligible;
  } catch {
    deps.fail(AccountCancelFailure.StateFailed);
    return outcome(AccountCancelKind.Failed);
  }
  if (!eligible) return outcome(AccountCancelKind.NotEligible);

  const gateway = deps.gateway();
  if (!gateway) {
    deps.fail(AccountCancelFailure.GatewayUnavailable);
    return outcome(AccountCancelKind.Failed);
  }

  let prepared: ReturnType<typeof accountCancelPrepareSchema.parse>;
  try {
    prepared = accountCancelPrepareSchema.parse(
      await deps.rpc(ServiceRpc.CustomerCancelPrepare, args),
    );
  } catch {
    deps.fail(AccountCancelFailure.PrepareFailed);
    return outcome(AccountCancelKind.Failed);
  }
  if (prepared.status === AccountCancelStatus.NotEligible) {
    return outcome(AccountCancelKind.NotEligible);
  }

  const refundRpc: RefundRpc = async (name, rpcArgs) =>
    name === ServiceRpc.PaymentRefundRequest
      ? prepared.refund
      : name === ServiceRpc.PaymentRefundConfirm
        ? withDeadlockRetry(() => deps.rpc(name, rpcArgs))
        : deps.rpc(name, rpcArgs);
  const result = await executeGatewayRefund(
    { gateway, rpc: refundRpc, actorId: "", now: deps.now },
    {
      receivableId: prepared.refund.receivable_id,
      originalPaymentId: prepared.refund.original_payment_id,
      amountCents: prepared.refund.amount_cents,
      reason: CANCEL_REASON,
      idempotencyKey: prepared.refund.refund_id,
    },
  );
  if (!result.ok) return outcome(AccountCancelKind.Failed);
  if (result.state === PaymentRefundState.Succeeded) return outcome(AccountCancelKind.Cancelled);
  if (result.state === PaymentRefundState.Pending || result.verifying) {
    return outcome(AccountCancelKind.Verifying);
  }
  return outcome(AccountCancelKind.Failed);
};
