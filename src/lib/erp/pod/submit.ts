import { z } from "zod";
import { JobDeferred, type JobHandler } from "@/lib/shared/jobs/runner";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { runPodSend } from "./send";
import { PodBlocker, PodSendOutcomeKind, type PodSendOutcome } from "./send-types";

export const POD_SUBMIT_JOB_KIND = "pod.submit";
export const POD_SUBMIT_BLOCKED_DEFER_SECONDS = 1800;
export const POD_SUBMIT_DISABLED_DEFER_SECONDS = 3600;
export const POD_SUBMIT_BUSY_DEFER_SECONDS = 120;
export const POD_SUBMIT_SWEEP_LIMIT = 100;

const FINAL_BLOCKERS: readonly string[] = [
  PodBlocker.AlreadySent,
  PodBlocker.OrderNotFound,
  PodBlocker.OrderNotOpen,
];

const payloadSchema = z.object({ order_id: z.string().uuid() });

const contextSchema = z.object({ enabled: z.boolean(), actor: z.string().uuid().nullable() });

export type PodSubmitDeps = {
  resolveProvider: (code: string) => Promise<PodProvider>;
  signUrl: (storageKey: string) => Promise<string | null>;
};

const isFinalBlock = (blockers: string[]) =>
  blockers.some((blocker) => FINAL_BLOCKERS.includes(blocker));

const settleOutcome = async (
  outcome: PodSendOutcome,
  orderId: string,
  rpc: Parameters<JobHandler>[1],
): Promise<void> => {
  if (outcome.kind === PodSendOutcomeKind.Sent) return;
  if (
    outcome.kind === PodSendOutcomeKind.InProgress ||
    outcome.kind === PodSendOutcomeKind.Unconfirmed
  ) {
    throw new JobDeferred(POD_SUBMIT_BUSY_DEFER_SECONDS);
  }
  if (outcome.kind === PodSendOutcomeKind.Failed && !outcome.retryable) return;
  if (outcome.kind === PodSendOutcomeKind.Blocked && isFinalBlock(outcome.blockers)) return;
  if (outcome.kind === PodSendOutcomeKind.Blocked) {
    await rpc(ServiceRpc.PodSubmitBlockedRecord, {
      p_order: orderId,
      p_blockers: outcome.blockers,
    });
    throw new JobDeferred(POD_SUBMIT_BLOCKED_DEFER_SECONDS);
  }
  throw new Error(`pod_submit_${outcome.kind}`);
};

export const createPodSubmitHandler =
  (deps: PodSubmitDeps): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const { order_id: orderId } = payloadSchema.parse(job.payload);
    const context = contextSchema.parse(await rpc(ServiceRpc.PodSubmitContext, {}));
    if (!context.enabled || !context.actor) {
      throw new JobDeferred(POD_SUBMIT_DISABLED_DEFER_SECONDS);
    }
    const outcome = await runPodSend(
      {
        rpc,
        actorId: context.actor,
        signUrl: deps.signUrl,
        resolveProvider: deps.resolveProvider,
      },
      { orderId, manual: false, reason: null },
    );
    job.signal.throwIfAborted();
    await settleOutcome(outcome, orderId, rpc);
  };
