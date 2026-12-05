import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { PodSendRun, type PodSendDeps } from "../send";
import {
  POD_SEND_REASON_MIN,
  PodBlocker,
  PodSendOutcomeKind,
  PodSendStatus,
  podSendClaimSchema,
  type PodSendOutcome,
} from "../send-types";
import type { PodReprintBearer, PodReprintReason } from "./types";

export type PodReprintRequest = {
  podOrderId: string;
  version: number;
  reasonCode: PodReprintReason;
  bearer: PodReprintBearer;
  note: string;
};

export async function runPodReprint(
  deps: PodSendDeps,
  request: PodReprintRequest,
): Promise<PodSendOutcome> {
  const note = request.note.trim();
  if (note.length < POD_SEND_REASON_MIN) {
    return { kind: PodSendOutcomeKind.Blocked, blockers: [PodBlocker.ManualReasonRequired] };
  }

  const claim = podSendClaimSchema.parse(
    await deps.rpc(ServiceRpc.PodReprintPrepare, {
      p_pod_order: request.podOrderId,
      p_version: request.version,
      p_actor: deps.actorId,
      p_reason_code: request.reasonCode,
      p_cost_bearer: request.bearer,
      p_note: note,
      p_confirmed: true,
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
