import { logError } from "@/lib/shared/logger";
import { PodErrorCode, isPodError } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import {
  PodLookupKind,
  PodOrderStatus,
  type PodOrder,
  type PodOrderInput,
  type PodRecipient,
  type PodReferenceLookup,
} from "@/lib/shared/pod/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { PodResolutionCode, PodResolutionError, classifyPodFailure } from "./quote-refresh";
import {
  POD_PRINT_FILE_TYPE,
  POD_SEND_REASON_MIN,
  PodBlocker,
  PodSendFailureKey,
  PodSendOutcomeKind,
  PodSendRecordOutcome,
  PodSendRecordState,
  PodSendStatus,
  podSendClaimSchema,
  podSendRecordSchema,
  type PodSendClaimed,
  type PodSendOutcome,
  type PodSendRecorded,
} from "./send-types";

export type PodSendRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type PodSendDeps = {
  rpc: PodSendRpc;
  signUrl: (storageKey: string) => Promise<string | null>;
  resolveProvider: (code: string) => Promise<PodProvider>;
  actorId: string;
};

export type PodSendRequest = { orderId: string; manual: boolean; reason: string | null };

const LOG_TAG = "pod_send";

export async function flagSplitOrders(rpc: PodSendRpc, podOrderId: string): Promise<void> {
  try {
    await rpc(ServiceRpc.PodSendSplitFlag, { p_pod_order: podOrderId });
  } catch (error) {
    logError(LOG_TAG, "split_flag_failed", error instanceof Error ? error.name : "rpc");
  }
}

const recordedState = (status: PodOrderStatus): PodSendRecordState | null => {
  if (status === PodOrderStatus.Passed) return PodSendRecordState.Accepted;
  if (status === PodOrderStatus.Printed) return PodSendRecordState.Printed;
  if (status === PodOrderStatus.Shipped || status === PodOrderStatus.Delivered) {
    return PodSendRecordState.Shipped;
  }
  if (status === PodOrderStatus.Failed || status === PodOrderStatus.Canceled) return null;
  return PodSendRecordState.Submitted;
};

const UNVERIFIED_STATUSES: ReadonlySet<PodOrderStatus> = new Set([
  PodOrderStatus.Unknown,
  PodOrderStatus.Draft,
  PodOrderStatus.Uploading,
]);

const terminalFailureKey = (status: PodOrderStatus) =>
  status === PodOrderStatus.Canceled
    ? PodSendFailureKey.ProviderCanceled
    : PodSendFailureKey.ProviderFailed;

const toRecipient = (shipTo: PodSendClaimed["ship_to"]): PodRecipient => ({
  name: shipTo.name,
  ...(shipTo.firstName && shipTo.lastName
    ? { firstName: shipTo.firstName, lastName: shipTo.lastName }
    : {}),
  email: shipTo.email,
  ...(shipTo.phone ? { phone: shipTo.phone } : {}),
  country: shipTo.country,
  postalCode: shipTo.postalCode,
  ...(shipTo.region ? { region: shipTo.region } : {}),
  city: shipTo.city,
  addressLine1: shipTo.line1,
  ...(shipTo.line2 ? { addressLine2: shipTo.line2 } : {}),
});

export async function runPodSend(
  deps: PodSendDeps,
  request: PodSendRequest,
): Promise<PodSendOutcome> {
  const reason = request.reason?.trim() ?? "";
  if (request.manual && reason.length < POD_SEND_REASON_MIN) {
    return {
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ManualReasonRequired],
    };
  }

  const claim = podSendClaimSchema.parse(
    await deps.rpc(ServiceRpc.PodSendClaim, {
      p_order: request.orderId,
      p_actor: deps.actorId,
      p_manual: request.manual,
      p_reason: request.manual ? reason : null,
    }),
  );
  if (claim.status === PodSendStatus.Blocked) {
    return { kind: PodSendOutcomeKind.Blocked, blockers: claim.blockers };
  }
  if (claim.status === PodSendStatus.InProgress) {
    return { kind: PodSendOutcomeKind.InProgress, referenceId: claim.reference_id };
  }
  return new PodSendRun(deps, claim).execute();
}

export class PodSendRun {
  private version: number;
  private readonly deps: PodSendDeps;
  private readonly claim: PodSendClaimed;

  constructor(deps: PodSendDeps, claim: PodSendClaimed) {
    this.deps = deps;
    this.claim = claim;
    this.version = claim.version;
  }

  async execute(): Promise<PodSendOutcome> {
    const lookup = this.claim.status === PodSendStatus.Resume && this.claim.create_called === true;
    let provider: PodProvider;
    try {
      provider = await this.deps.resolveProvider(this.claim.provider);
    } catch (error) {
      const code =
        error instanceof PodResolutionError ? error.code : PodResolutionCode.NotConfigured;
      return lookup ? this.unconfirmed() : this.retry(code);
    }
    return lookup ? this.resolve(provider, true) : this.create(provider);
  }

  private async create(provider: PodProvider): Promise<PodSendOutcome> {
    const input = await this.buildInput();
    if (!input) return this.retry(PodSendFailureKey.FileUnavailable);
    try {
      provider.validateOrderInput?.(input);
    } catch (error) {
      if (!isPodError(error)) throw error;
      logError(LOG_TAG, "input_invalid", error.code);
      return this.retry(PodSendFailureKey.InputInvalid);
    }
    const calling = await this.record({ p_outcome: PodSendRecordOutcome.Calling });
    if (!calling) return this.unconfirmed();

    let result;
    try {
      result = await provider.createOrder(input);
    } catch (error) {
      if (isPodError(error) && error.code === PodErrorCode.Auth) {
        return this.retry(classifyPodFailure(error).key);
      }
      if (isPodError(error) && error.code === PodErrorCode.InvalidRequest) {
        return this.fail(classifyPodFailure(error).key);
      }
      logError(LOG_TAG, "create_threw", isPodError(error) ? error.code : "unexpected");
      return this.resolve(provider, false);
    }
    if (result.kind === "created") return this.submitted(result.order);
    return this.resolve(provider, false);
  }

  private async buildInput(): Promise<PodOrderInput | null> {
    const items: PodOrderInput["items"] = [];
    for (const item of this.claim.items) {
      let url: string | null = null;
      try {
        url = await this.deps.signUrl(item.storage_key);
      } catch {
        url = null;
      }
      if (!url) return null;
      items.push({
        itemReferenceId: item.item_reference,
        productUid: item.product_uid,
        quantity: item.quantity,
        files: [{ url, type: POD_PRINT_FILE_TYPE }],
      });
    }
    return {
      referenceId: this.claim.reference_id,
      customerReferenceId: this.claim.customer_reference,
      currency: this.claim.currency,
      shipmentMethodUid: this.claim.shipment_method,
      recipient: toRecipient(this.claim.ship_to),
      items,
    };
  }

  private async resolve(provider: PodProvider, final: boolean): Promise<PodSendOutcome> {
    let lookup: PodReferenceLookup;
    try {
      lookup = await provider.findOrderByReference(this.claim.reference_id);
    } catch (error) {
      logError(LOG_TAG, "find_failed", isPodError(error) ? error.code : "unexpected");
      if (isPodError(error) && error.code === PodErrorCode.MultipleOrders) {
        await flagSplitOrders(this.deps.rpc, this.claim.pod_order_id);
      }
      return this.unconfirmed();
    }
    if (lookup.kind === PodLookupKind.Found) return this.submitted(lookup.order);
    if (lookup.kind !== PodLookupKind.NoneConfirmed || !final) return this.unconfirmed();
    const missed = await this.record({ p_outcome: PodSendRecordOutcome.Miss });
    if (missed?.status === "failed") {
      return {
        kind: PodSendOutcomeKind.Failed,
        referenceId: this.claim.reference_id,
        errorKey: PodSendFailureKey.NotFoundAtProvider,
      };
    }
    return { kind: PodSendOutcomeKind.Unconfirmed, referenceId: this.claim.reference_id };
  }

  private async submitted(order: PodOrder): Promise<PodSendOutcome> {
    const state = recordedState(order.status);
    if (UNVERIFIED_STATUSES.has(order.status)) {
      logError(LOG_TAG, "found_status_unverified", order.status);
    }
    if (!state) return this.fail(terminalFailureKey(order.status));
    const recorded = await this.record({
      p_outcome: PodSendRecordOutcome.Submitted,
      p_state: state,
      p_external_id: order.externalId,
    });
    if (!recorded || recorded.late) return this.unconfirmed();
    return {
      kind: PodSendOutcomeKind.Sent,
      referenceId: this.claim.reference_id,
      externalId: order.externalId,
    };
  }

  private async fail(errorKey: string): Promise<PodSendOutcome> {
    const recorded = await this.record({
      p_outcome: PodSendRecordOutcome.Failed,
      p_error: errorKey,
    });
    if (!recorded) return this.unconfirmed();
    return {
      kind: PodSendOutcomeKind.Failed,
      referenceId: this.claim.reference_id,
      errorKey,
    };
  }

  private async retry(errorKey: string): Promise<PodSendOutcome> {
    const recorded = await this.record({
      p_outcome: PodSendRecordOutcome.Retry,
      p_error: errorKey,
    });
    if (!recorded) return this.unconfirmed();
    return {
      kind: PodSendOutcomeKind.Failed,
      referenceId: this.claim.reference_id,
      errorKey,
      retryable: true,
    };
  }

  private async unconfirmed(): Promise<PodSendOutcome> {
    await this.record({ p_outcome: PodSendRecordOutcome.Unknown });
    return { kind: PodSendOutcomeKind.Unconfirmed, referenceId: this.claim.reference_id };
  }

  private async record(extra: ServiceRpcArgs): Promise<PodSendRecorded | null> {
    try {
      const recorded = podSendRecordSchema.parse(
        await this.deps.rpc(ServiceRpc.PodSendRecord, {
          p_pod_order: this.claim.pod_order_id,
          p_version: this.version,
          ...extra,
        }),
      );
      this.version = recorded.version;
      return recorded;
    } catch (error) {
      logError(LOG_TAG, "record_failed", isPodError(error) ? error.code : "rpc");
      return null;
    }
  }
}
