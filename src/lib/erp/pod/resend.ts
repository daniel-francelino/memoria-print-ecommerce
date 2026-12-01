import { logError } from "@/lib/shared/logger";
import { isPodError } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { PodSendRun, type PodSendDeps } from "./send";
import { PodQueueState } from "./send-queue-types";
import {
  POD_SEND_REASON_MIN,
  PodBlocker,
  PodResendSearch,
  PodSendOutcomeKind,
  PodSendStatus,
  podSendClaimSchema,
  type PodSendOutcome,
} from "./send-types";

export const POD_RESEND_MIN_AGE_MS = 15 * 60 * 1000;

export type PodResendAttempt = {
  id: string;
  provider: string;
  referenceId: string;
  state: string;
  version: number;
  externalId: string | null;
  failedAt: string;
};

export type PodResendDeps = PodSendDeps & {
  loadAttempt: (orderId: string) => Promise<PodResendAttempt | null>;
  now: () => Date;
};

export type PodResendRequest = { orderId: string; reason: string };

const LOG_TAG = "pod_resend";

const blocked = (code: PodBlocker): PodSendOutcome => ({
  kind: PodSendOutcomeKind.Blocked,
  blockers: [code],
});

const searchProvider = async (deps: PodResendDeps, code: string, referenceId: string) => {
  let provider: PodProvider;
  try {
    provider = await deps.resolveProvider(code);
  } catch {
    return { searched: false as const };
  }
  try {
    return { searched: true as const, found: await provider.findOrderByReference(referenceId) };
  } catch (error) {
    logError(LOG_TAG, "search_failed", isPodError(error) ? error.code : "unexpected");
    return { searched: false as const };
  }
};

export async function runPodResend(
  deps: PodResendDeps,
  request: PodResendRequest,
): Promise<PodSendOutcome> {
  const reason = request.reason.trim();
  if (reason.length < POD_SEND_REASON_MIN) return blocked(PodBlocker.ManualReasonRequired);

  const attempt = await deps.loadAttempt(request.orderId);
  if (!attempt) return blocked(PodBlocker.ResendNotAllowed);
  if (attempt.state === PodQueueState.Pending || attempt.state === PodQueueState.Submitting) {
    return { kind: PodSendOutcomeKind.InProgress, referenceId: attempt.referenceId };
  }
  if (attempt.state !== PodQueueState.Failed || attempt.externalId) {
    return blocked(PodBlocker.ResendNotAllowed);
  }
  if (deps.now().getTime() - new Date(attempt.failedAt).getTime() < POD_RESEND_MIN_AGE_MS) {
    return blocked(PodBlocker.ResendTooSoon);
  }

  const search = await searchProvider(deps, attempt.provider, attempt.referenceId);
  if (!search.searched) return blocked(PodBlocker.ResendSearchFailed);
  if (search.found) return blocked(PodBlocker.ResendFound);
  const searchedAt = deps.now();

  const claim = podSendClaimSchema.parse(
    await deps.rpc(ServiceRpc.PodResendPrepare, {
      p_pod_order: attempt.id,
      p_version: attempt.version,
      p_actor: deps.actorId,
      p_reason: reason,
      p_confirmed: true,
      p_searched_reference: attempt.referenceId,
      p_search_outcome: PodResendSearch.None,
      p_searched_at: searchedAt.toISOString(),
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
