import { logError } from "@/lib/shared/logger";
import { isPodError } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodOrderStatus, type PodOrder } from "@/lib/shared/pod/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  PodCancelKind,
  PodCancelRecordOutcome,
  PodCancelRpcStatus,
  podCancelClaimSchema,
  podCancelRecordSchema,
  podCancelRefundTargetSchema,
  type PodCancelClaim,
  type PodCancelNoticeKind,
  type PodCancelOutcome,
} from "./cancel-types";
import { PodResolutionCode, PodResolutionError } from "./quote-refresh";

export type PodCancelRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type PodCancelDeps = {
  rpc: PodCancelRpc;
  resolveProvider: (podOrderId: string) => Promise<PodProvider>;
  actorId: string;
};

export type PodCancelRequest = {
  podOrderId: string;
  version: number;
  reason: string;
  confirmed: true;
};

export type PodCancelRefundRequest = {
  podOrderId: string;
  override: boolean;
  reason: string | null;
};

export type PodRefundInput = {
  receivableId: string;
  originalPaymentId: string;
  amountCents: number;
  reason: string;
  idempotencyKey: string;
};

export type PodCancelRefundDeps<R> = {
  rpc: PodCancelRpc;
  refund: (input: PodRefundInput) => Promise<R>;
  actorId: string;
};

const LOG_TAG = "pod_cancel";

const refusedStates: Partial<Record<PodOrderStatus, string>> = {
  [PodOrderStatus.Printed]: "printed",
  [PodOrderStatus.Shipped]: "shipped",
  [PodOrderStatus.Delivered]: "delivered",
  [PodOrderStatus.Failed]: "failed",
};

export async function runPodCancel(
  deps: PodCancelDeps,
  request: PodCancelRequest,
): Promise<PodCancelOutcome> {
  let provider: PodProvider;
  try {
    provider = await deps.resolveProvider(request.podOrderId);
  } catch (error) {
    const code = error instanceof PodResolutionError ? error.code : PodResolutionCode.NotConfigured;
    return { kind: PodCancelKind.NotConfigured, code };
  }

  const claim = podCancelClaimSchema.parse(
    await deps.rpc(ServiceRpc.PodCancelRequest, {
      p_pod_order: request.podOrderId,
      p_version: request.version,
      p_actor: deps.actorId,
      p_reason: request.reason,
      p_confirmed: request.confirmed,
    }),
  );
  const order = await askProvider(provider, claim);
  return new PodCancelRun(deps, claim).settle(order);
}

async function askProvider(provider: PodProvider, claim: PodCancelClaim): Promise<PodOrder | null> {
  try {
    if (claim.status === PodCancelRpcStatus.Resume)
      return await provider.getOrder(claim.external_id);
    return await provider.cancelOrder(claim.external_id);
  } catch (error) {
    logError(LOG_TAG, "provider_failed", isPodError(error) ? error.code : "unexpected");
  }
  if (claim.status === PodCancelRpcStatus.Resume) return null;
  try {
    return await provider.getOrder(claim.external_id);
  } catch {
    return null;
  }
}

class PodCancelRun {
  private readonly deps: PodCancelDeps;
  private readonly claim: PodCancelClaim;

  constructor(deps: PodCancelDeps, claim: PodCancelClaim) {
    this.deps = deps;
    this.claim = claim;
  }

  async settle(order: PodOrder | null): Promise<PodCancelOutcome> {
    if (!order) return this.unconfirmed();
    if (order.status === PodOrderStatus.Canceled) {
      return this.record(PodCancelRecordOutcome.Canceled, null, PodCancelKind.Canceled);
    }
    const refused = refusedStates[order.status];
    if (refused) return this.record(PodCancelRecordOutcome.Refused, refused, PodCancelKind.Refused);
    return this.unconfirmed();
  }

  private async unconfirmed(): Promise<PodCancelOutcome> {
    await this.record(PodCancelRecordOutcome.Unknown, null, PodCancelKind.Unconfirmed);
    return { kind: PodCancelKind.Unconfirmed, referenceId: this.claim.reference_id };
  }

  private async record(
    outcome: PodCancelRecordOutcome,
    state: string | null,
    kind: PodCancelNoticeKind,
  ): Promise<PodCancelOutcome> {
    try {
      podCancelRecordSchema.parse(
        await this.deps.rpc(ServiceRpc.PodCancelRecord, {
          p_pod_order: this.claim.pod_order_id,
          p_version: this.claim.version,
          p_actor: this.deps.actorId,
          p_outcome: outcome,
          p_state: state,
        }),
      );
      return { kind, referenceId: this.claim.reference_id };
    } catch (error) {
      logError(LOG_TAG, "record_failed", isPodError(error) ? error.code : "rpc");
      return { kind: PodCancelKind.Unconfirmed, referenceId: this.claim.reference_id };
    }
  }
}

export type PodCancelResetRequest = { podOrderId: string; version: number; reason: string };

export async function runPodCancelReset(
  deps: Pick<PodCancelDeps, "rpc" | "actorId">,
  request: PodCancelResetRequest,
): Promise<void> {
  podCancelRecordSchema.parse(
    await deps.rpc(ServiceRpc.PodCancelRecord, {
      p_pod_order: request.podOrderId,
      p_version: request.version,
      p_actor: deps.actorId,
      p_outcome: PodCancelRecordOutcome.NotCanceled,
      p_state: null,
      p_reason: request.reason,
    }),
  );
}

export async function runPodCancelRefund<R>(
  deps: PodCancelRefundDeps<R>,
  request: PodCancelRefundRequest,
): Promise<{ refund: R; otherReceipts: number }> {
  const target = podCancelRefundTargetSchema.parse(
    await deps.rpc(ServiceRpc.PodCancelRefundTarget, {
      p_pod_order: request.podOrderId,
      p_actor: deps.actorId,
      p_override: request.override,
      p_reason: request.reason,
    }),
  );
  const refund = await deps.refund({
    receivableId: target.receivable_id,
    originalPaymentId: target.original_payment_id,
    amountCents: target.amount_cents,
    reason: target.reason,
    idempotencyKey: target.idempotency_key,
  });
  return { refund, otherReceipts: target.other_receipts };
}
