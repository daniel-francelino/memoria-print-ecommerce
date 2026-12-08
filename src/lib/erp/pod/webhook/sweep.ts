import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import type { JobHandler } from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  POD_EVENT_ALERT_ATTEMPTS,
  POD_EVENT_ALERT_LIMIT,
  POD_EVENT_STUCK_HOURS,
} from "@/lib/erp/pod/events-types";
import { confirmPodEvent } from "@/lib/erp/pod/webhook/confirm";
import { resolveConfirmProvider } from "@/lib/erp/pod/webhook/confirm-provider.server";
import { PodWebhookEnv, type PodProviderResolver } from "@/lib/erp/pod/webhook/types";
import { resolveExpectedPodLivemode } from "@/lib/erp/pod/webhook/verifier";

export const POD_EVENTS_JOB_KIND = "pod.events";
export const POD_EVENTS_LIMIT = 20;

const LOG_TAG = "pod_events_sweep";

const dueSchema = z.array(z.string().uuid());

export const createPodEventsHandler =
  (
    readEnv: (name: string) => string | undefined,
    resolveProvider: PodProviderResolver = () => resolveConfirmProvider(readEnv),
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const env = resolveExpectedPodLivemode(readEnv);
    if (!env.ok) throw new Error(env.issue);
    const expectedStoreId = readEnv(PodWebhookEnv.StoreId)?.trim() || undefined;
    const due = dueSchema.parse(await rpc(ServiceRpc.PodEventsDue, { p_limit: POD_EVENTS_LIMIT }));
    for (const eventId of due) {
      job.signal.throwIfAborted();
      try {
        await confirmPodEvent({ rpc, resolveProvider, expectedStoreId }, eventId);
        await rpc(ServiceRpc.PodEventProcess, {
          p_event: eventId,
          p_expected_livemode: env.livemode,
        });
      } catch (error) {
        job.signal.throwIfAborted();
        logError(
          LOG_TAG,
          "process_failed",
          eventId,
          error instanceof Error ? error.name : "unknown",
        );
      }
    }
    job.signal.throwIfAborted();
    try {
      await rpc(ServiceRpc.PodEventsAlertSweep, {
        p_failed_attempts: POD_EVENT_ALERT_ATTEMPTS,
        p_stuck_hours: POD_EVENT_STUCK_HOURS,
        p_limit: POD_EVENT_ALERT_LIMIT,
      });
    } catch (error) {
      job.signal.throwIfAborted();
      logError(LOG_TAG, "alert_sweep_failed", error instanceof Error ? error.name : "unknown");
    }
  };
