import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import { PodOrderStatus } from "@/lib/shared/pod/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { observeStoreEvent, storeTargetSchema } from "@/lib/erp/pod/webhook/store-observe";
import {
  PodConfirmOutcome,
  type PodProviderResolver,
  type PodWebhookRpc,
} from "@/lib/erp/pod/webhook/types";

const LOG_TAG = "pod_event_confirm";

const targetSchema = z.object({
  required: z.boolean(),
  store: storeTargetSchema.optional(),
  external_id: z.string().min(1).nullish(),
  reference_id: z.string().min(1).nullish(),
  fresh: z.boolean().nullish(),
});

export type PodConfirmDeps = {
  rpc: PodWebhookRpc;
  resolveProvider: PodProviderResolver;
  timeoutMs?: number;
  expectedStoreId?: string | undefined;
};

async function confirmWithProvider(
  deps: PodConfirmDeps,
  eventId: string,
): Promise<PodConfirmOutcome> {
  const target = targetSchema.parse(
    await deps.rpc(ServiceRpc.PodEventConfirmTarget, { p_event: eventId }),
  );
  if (target.store !== undefined) {
    return observeStoreEvent(
      {
        rpc: deps.rpc,
        resolveProvider: deps.resolveProvider,
        expectedStoreId: deps.expectedStoreId,
      },
      eventId,
      target.store,
    );
  }
  if (!target.required) return PodConfirmOutcome.NotRequired;
  if (!target.external_id) return PodConfirmOutcome.NoOrder;
  if (target.fresh) return PodConfirmOutcome.Fresh;
  const provider = deps.resolveProvider();
  if (provider === null) return PodConfirmOutcome.NotConfigured;
  const order = await provider.getOrder(target.external_id);
  const sameOrder =
    order.externalId === target.external_id &&
    (!target.reference_id || order.referenceId === target.reference_id);
  if (!sameOrder) return PodConfirmOutcome.Mismatch;
  if (order.status === PodOrderStatus.Unknown) return PodConfirmOutcome.UnknownStatus;
  await deps.rpc(ServiceRpc.PodEventConfirm, {
    p_event: eventId,
    p_external_id: order.externalId,
    p_provider_state: order.status,
  });
  return PodConfirmOutcome.Confirmed;
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number | undefined): Promise<T | "timeout"> {
  if (timeoutMs === undefined) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

export async function confirmPodEvent(
  deps: PodConfirmDeps,
  eventId: string,
): Promise<PodConfirmOutcome> {
  const work = confirmWithProvider(deps, eventId);
  work.catch(() => undefined);
  try {
    const outcome = await withTimeout(work, deps.timeoutMs);
    if (outcome === "timeout") {
      logError(LOG_TAG, PodConfirmOutcome.TimedOut, eventId);
      return PodConfirmOutcome.TimedOut;
    }
    if (
      outcome !== PodConfirmOutcome.Confirmed &&
      outcome !== PodConfirmOutcome.Fresh &&
      outcome !== PodConfirmOutcome.StoreObserved &&
      outcome !== PodConfirmOutcome.NotRequired
    ) {
      logError(LOG_TAG, outcome, eventId);
    }
    return outcome;
  } catch (error) {
    logError(
      LOG_TAG,
      PodConfirmOutcome.Failed,
      eventId,
      error instanceof Error ? error.name : "unknown",
    );
    return PodConfirmOutcome.Failed;
  }
}
