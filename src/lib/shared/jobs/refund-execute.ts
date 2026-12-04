import { z } from "zod";
import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { logError } from "@/lib/shared/logger";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { PaymentRefundConfirmState, PaymentRefundState } from "@/lib/shared/payments/records";
import {
  GatewayReferenceKind,
  RefundStatus,
  type GatewayRefund,
} from "@/lib/shared/payments/types";
import { fail, type Result } from "@/lib/shared/server-utils";
import {
  ServiceRpc,
  ServiceRpcError,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

export type RefundRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export const REFUND_ORPHANS_JOB_KIND = "payments.refund_orphans";
export const REFUND_ORPHAN_AFTER_SECONDS = 3600;
export const REFUND_ORPHAN_BATCH = 20;
export const REFUND_SWEEP_DELAY_MS = 65 * 60 * 1000;
export const REFUND_KEY_PREFIX = "refund:";

const LOG_TAG = "gateway_refund";

export const RefundErrorKey = {
  GatewayUnavailable: "refund_gateway_unavailable",
  GatewayRejected: "refund_gateway_rejected",
  OutcomeUnknown: "refund_outcome_unknown",
  PaymentUnlinked: "refund_payment_unlinked",
} as const;

export type RefundRequestInput = {
  receivableId: string;
  originalPaymentId: string;
  amountCents: number;
  reason: string;
  idempotencyKey: string;
};

export type RefundSummary = {
  refundId: string;
  state: PaymentRefundState;
  verifying: boolean;
  notice: string | null;
};

export type RefundDeps = {
  gateway: PaymentGateway;
  rpc: RefundRpc;
  actorId: string;
  now: () => Date;
};

const requestedSchema = z.object({
  refund_id: z.string().uuid(),
  state: z.nativeEnum(PaymentRefundState),
  receivable_id: z.string().uuid(),
  payment_external_ref: z.string().nullish(),
  amount_cents: z.number().int().positive(),
  currency: z.string().min(1),
});

const settledSchema = z.object({ state: z.nativeEnum(PaymentRefundState) });

const orphanListSchema = z.array(
  z.object({
    refund_id: z.string().uuid(),
    payment_external_ref: z.string().nullish(),
    amount_cents: z.number().int().positive(),
    currency: z.string().min(1),
  }),
);

type Orphan = z.infer<typeof orphanListSchema>[number];

export const confirmStateOf = (status: RefundStatus): PaymentRefundConfirmState => {
  if (status === RefundStatus.Succeeded) return PaymentRefundConfirmState.Succeeded;
  if (status === RefundStatus.Failed) return PaymentRefundConfirmState.Failed;
  if (status === RefundStatus.Canceled) return PaymentRefundConfirmState.Canceled;
  return PaymentRefundConfirmState.Pending;
};

const leavesOutcomeOpen = (error: unknown): boolean =>
  !(error instanceof PaymentError) ||
  error.outcomeUnknown ||
  error.code === PaymentErrorCode.IdempotencyConflict;

const rpcFailure = (error: unknown, fallback: string) =>
  fail({ message: error instanceof ServiceRpcError ? error.message : "" }, fallback);

async function confirm(
  rpc: RefundRpc,
  refundId: string,
  state: PaymentRefundConfirmState,
  externalId: string | null,
): Promise<PaymentRefundState> {
  const data = await rpc(ServiceRpc.PaymentRefundConfirm, {
    p_refund: refundId,
    p_state: state,
    p_external_id: externalId,
  });
  return settledSchema.parse(data).state;
}

async function scheduleOrphanSweep(deps: RefundDeps, refundId: string): Promise<void> {
  try {
    await deps.rpc(ServiceRpc.JobsEnqueue, {
      p_kind: REFUND_ORPHANS_JOB_KIND,
      p_dedupe_key: `${REFUND_ORPHANS_JOB_KIND}:${refundId}`,
      p_run_at: new Date(deps.now().getTime() + REFUND_SWEEP_DELAY_MS).toISOString(),
    });
  } catch {
    logError(LOG_TAG, "sweep_not_scheduled");
  }
}

const notSent = (refundId: string, key: string): Result<RefundSummary> => ({
  ok: true,
  refundId,
  state: PaymentRefundState.Failed,
  verifying: false,
  notice: dbErrorMessage(key),
});

async function verifying(deps: RefundDeps, refundId: string): Promise<Result<RefundSummary>> {
  await scheduleOrphanSweep(deps, refundId);
  return {
    ok: true,
    refundId,
    state: PaymentRefundState.Requested,
    verifying: true,
    notice: dbErrorMessage(RefundErrorKey.OutcomeUnknown),
  };
}

export async function executeGatewayRefund(
  deps: RefundDeps,
  input: RefundRequestInput,
): Promise<Result<RefundSummary>> {
  let row: z.infer<typeof requestedSchema>;
  try {
    row = requestedSchema.parse(
      await deps.rpc(ServiceRpc.PaymentRefundRequest, {
        p_receivable: input.receivableId,
        p_original_payment: input.originalPaymentId,
        p_amount_cents: input.amountCents,
        p_reason: input.reason,
        p_idempotency_key: `${REFUND_KEY_PREFIX}${input.idempotencyKey}`,
        p_actor: deps.actorId,
      }),
    );
  } catch (error) {
    return rpcFailure(error, "Não foi possível pedir o reembolso.");
  }
  if (row.state !== PaymentRefundState.Requested) {
    return { ok: true, refundId: row.refund_id, state: row.state, verifying: false, notice: null };
  }

  const paymentRef = row.payment_external_ref ?? null;
  if (paymentRef === null) {
    try {
      await confirm(deps.rpc, row.refund_id, PaymentRefundConfirmState.Failed, null);
    } catch {
      logError(LOG_TAG, "confirm_failed");
    }
    return notSent(row.refund_id, RefundErrorKey.PaymentUnlinked);
  }

  let refund: GatewayRefund;
  try {
    refund = await deps.gateway.refund({
      paymentId: paymentRef,
      money: { amountCents: row.amount_cents, currency: row.currency },
      idempotencyKey: `${REFUND_KEY_PREFIX}${row.refund_id}`,
      refundRowId: row.refund_id,
      reference: { kind: GatewayReferenceKind.Receivable, id: row.receivable_id },
    });
  } catch (error) {
    if (leavesOutcomeOpen(error)) return verifying(deps, row.refund_id);
    try {
      await confirm(deps.rpc, row.refund_id, PaymentRefundConfirmState.Failed, null);
    } catch {
      return verifying(deps, row.refund_id);
    }
    return notSent(row.refund_id, RefundErrorKey.GatewayRejected);
  }

  try {
    const state = await confirm(
      deps.rpc,
      row.refund_id,
      confirmStateOf(refund.status),
      refund.externalId,
    );
    return { ok: true, refundId: row.refund_id, state, verifying: false, notice: null };
  } catch {
    logError(LOG_TAG, "confirm_failed");
    return verifying(deps, row.refund_id);
  }
}

export type OrphanSweepDeps = {
  gateway: PaymentGateway;
  rpc: RefundRpc;
  signal: AbortSignal;
};

async function flagLookupFailed(deps: OrphanSweepDeps, refundId: string, error: string) {
  await deps.rpc(ServiceRpc.PaymentRefundLookupFailed, { p_refund: refundId, p_error: error });
}

async function settleOrphan(deps: OrphanSweepDeps, orphan: Orphan): Promise<void> {
  const paymentRef = orphan.payment_external_ref ?? null;
  if (paymentRef === null) {
    await flagLookupFailed(deps, orphan.refund_id, "payment_ref_missing");
    return;
  }
  let found: GatewayRefund | null;
  try {
    found = await deps.gateway.findRefund({ paymentId: paymentRef, refundRowId: orphan.refund_id });
  } catch (error) {
    const reason = error instanceof PaymentError ? error.code : "lookup_failed";
    await flagLookupFailed(deps, orphan.refund_id, reason);
    return;
  }
  if (found === null) {
    await confirm(deps.rpc, orphan.refund_id, PaymentRefundConfirmState.Canceled, null);
    return;
  }
  const sameMoney =
    found.money.amountCents === orphan.amount_cents && found.money.currency === orphan.currency;
  if (!sameMoney) {
    await flagLookupFailed(deps, orphan.refund_id, "refund_mismatch");
    return;
  }
  await confirm(deps.rpc, orphan.refund_id, confirmStateOf(found.status), found.externalId);
}

export async function sweepRefundOrphans(deps: OrphanSweepDeps): Promise<void> {
  const orphans = orphanListSchema.parse(
    await deps.rpc(ServiceRpc.PaymentRefundOrphansList, {
      p_older_than_seconds: REFUND_ORPHAN_AFTER_SECONDS,
      p_limit: REFUND_ORPHAN_BATCH,
    }),
  );
  let failures = 0;
  for (const orphan of orphans) {
    deps.signal.throwIfAborted();
    try {
      await settleOrphan(deps, orphan);
    } catch {
      failures += 1;
      logError(LOG_TAG, "orphan_failed");
    }
  }
  if (failures > 0) throw new Error("refund_orphans_failed");
}
