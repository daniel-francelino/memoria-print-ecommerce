import { logError } from "@/lib/shared/logger";
import type { JobHandler } from "@/lib/shared/jobs/runner";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { runPodSend } from "./send";
import { podStuckListSchema } from "./send-queue-types";
import { PodSendOutcomeKind } from "./send-types";
import { POD_SUBMIT_SWEEP_LIMIT } from "./submit";

export const POD_RESUME_JOB_KIND = "pod.resume";
export const POD_RESUME_LIMIT = 20;
export const POD_UNCONFIRMED_ALERT_MINUTES = 60;
export const POD_UNSENT_ALERT_MINUTES = 120;
export const POD_UNSENT_LIMIT = 100;

const LOG_TAG = "pod_resume";

export const createPodResumeHandler =
  (resolveProvider: (code: string) => Promise<PodProvider>): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const stuck = podStuckListSchema.parse(
      await rpc(ServiceRpc.PodSendStuckList, { p_limit: POD_RESUME_LIMIT }),
    );
    for (const item of stuck) {
      job.signal.throwIfAborted();
      try {
        const outcome = await runPodSend(
          {
            rpc,
            actorId: item.actor,
            signUrl: async () => null,
            resolveProvider,
          },
          { orderId: item.order_id, manual: item.manual, reason: item.reason },
        );
        if (
          outcome.kind === PodSendOutcomeKind.Unconfirmed &&
          item.age_minutes >= POD_UNCONFIRMED_ALERT_MINUTES
        ) {
          logError(LOG_TAG, "needs_reconciliation", outcome.referenceId);
        }
      } catch (error) {
        job.signal.throwIfAborted();
        logError(
          LOG_TAG,
          "resume_failed",
          item.order_id,
          error instanceof Error ? error.name : "unknown",
        );
      }
    }
    job.signal.throwIfAborted();
    try {
      await rpc(ServiceRpc.PodSubmitSweep, { p_limit: POD_SUBMIT_SWEEP_LIMIT });
    } catch (error) {
      logError(LOG_TAG, "submit_sweep_failed", error instanceof Error ? error.name : "unknown");
    }
    job.signal.throwIfAborted();
    await rpc(ServiceRpc.PodUnsentNotify, {
      p_minutes: POD_UNSENT_ALERT_MINUTES,
      p_limit: POD_UNSENT_LIMIT,
    });
  };
