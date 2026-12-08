import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { normalizeGelatoEvent } from "@/lib/erp/pod/webhook/normalize";
import {
  POD_WEBHOOK_PROVIDER,
  PodEventState,
  PodWebhookOutcome,
  PodWebhookStatus,
  type NormalizedPodEvent,
  type PodWebhookRequest,
  type PodWebhookResult,
  type PodWebhookRpc,
  type PodWebhookVerifier,
} from "@/lib/erp/pod/webhook/types";

export type PodWebhookIngestDeps = {
  verifier: PodWebhookVerifier;
  expectedLivemode: boolean;
  rpc: PodWebhookRpc;
  confirm?: (eventId: string) => Promise<unknown>;
};

const LOG_TAG = "pod_webhook";

const inboxResultSchema = z.object({
  event_id: z.string().uuid(),
  state: z.string(),
  duplicate: z.boolean(),
});

const processResultSchema = z.object({ state: z.string() });

const HANDLED_STATES: ReadonlySet<string> = new Set([
  PodEventState.Processed,
  PodEventState.Ignored,
]);

const result = (outcome: PodWebhookOutcome, status: number): PodWebhookResult => ({
  status,
  outcome,
});

export function toInboxPayload(event: NormalizedPodEvent): Record<string, unknown> {
  return {
    ...(event.externalId ? { externalId: event.externalId } : {}),
    ...(event.orderReference ? { orderReference: event.orderReference } : {}),
    ...(event.storeProductId ? { storeProductId: event.storeProductId } : {}),
    ...(event.storeId ? { storeId: event.storeId } : {}),
    ...(event.status ? { status: event.status } : {}),
    ...(event.occurredAt ? { occurredAt: event.occurredAt } : {}),
    ...(event.tracking ? { tracking: event.tracking } : {}),
    ...(event.envUnverified ? { envUnverified: true } : {}),
  };
}

async function isVerified(
  verifier: PodWebhookVerifier,
  request: PodWebhookRequest,
): Promise<boolean> {
  try {
    return await verifier.verify(request);
  } catch {
    return false;
  }
}

async function store(deps: PodWebhookIngestDeps, event: NormalizedPodEvent) {
  try {
    const data = await deps.rpc(ServiceRpc.PodEventIngest, {
      p_provider: POD_WEBHOOK_PROVIDER,
      p_event_id: event.eventId,
      p_type: event.type,
      p_livemode: event.livemode,
      p_payload: toInboxPayload(event),
    });
    const parsed = inboxResultSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function settledState(deps: PodWebhookIngestDeps, eventId: string): Promise<string | null> {
  try {
    await deps.confirm?.(eventId);
    const outcome = await deps.rpc(ServiceRpc.PodEventProcess, {
      p_event: eventId,
      p_expected_livemode: deps.expectedLivemode,
    });
    const parsed = processResultSchema.safeParse(outcome);
    return parsed.success ? parsed.data.state : null;
  } catch {
    return null;
  }
}

async function runProcessor(
  deps: PodWebhookIngestDeps,
  eventId: string,
): Promise<PodWebhookResult> {
  const state = await settledState(deps, eventId);
  if (state !== null && state !== PodEventState.Failed) {
    return result(PodWebhookOutcome.Processed, PodWebhookStatus.Ok);
  }
  logError(LOG_TAG, PodWebhookOutcome.ProcessingFailed);
  return result(PodWebhookOutcome.ProcessingFailed, PodWebhookStatus.Ok);
}

export async function ingestPodWebhook(
  deps: PodWebhookIngestDeps,
  request: PodWebhookRequest,
): Promise<PodWebhookResult> {
  if (!(await isVerified(deps.verifier, request))) {
    logError(LOG_TAG, PodWebhookOutcome.Unauthorized);
    return result(PodWebhookOutcome.Unauthorized, PodWebhookStatus.Unauthorized);
  }
  const event = await normalizeGelatoEvent(request.rawBody, deps.expectedLivemode);
  if (event === null) {
    logError(LOG_TAG, PodWebhookOutcome.PayloadRejected);
    return result(PodWebhookOutcome.PayloadRejected, PodWebhookStatus.BadRequest);
  }
  const stored = await store(deps, event);
  if (stored === null) {
    logError(LOG_TAG, PodWebhookOutcome.InboxFailed);
    return result(PodWebhookOutcome.InboxFailed, PodWebhookStatus.ServerError);
  }
  if (HANDLED_STATES.has(stored.state)) {
    return result(PodWebhookOutcome.AlreadyHandled, PodWebhookStatus.Ok);
  }
  return runProcessor(deps, stored.event_id);
}
