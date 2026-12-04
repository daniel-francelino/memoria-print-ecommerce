import { Action, type ActionKey } from "@/lib/shared/auth/actions";
import { ServiceRpc, type ServiceRpcName } from "@/lib/shared/supabase/service.server";
import { podEventReprocessResultSchema, type PodEventReprocessInput } from "./events-types";

export type PodEventReprocessDeps = {
  requireAction: (action: ActionKey) => Promise<{ userId: string } | null>;
  rpc: (name: ServiceRpcName, args: Record<string, unknown>) => Promise<unknown>;
  expectedLivemode: () => boolean;
  confirm?: (eventId: string) => Promise<unknown>;
};

export type PodEventReprocessOutcome = { denied: true } | { denied: false; state: string };

export async function runPodEventReprocess(
  deps: PodEventReprocessDeps,
  input: PodEventReprocessInput,
): Promise<PodEventReprocessOutcome> {
  const caller = await deps.requireAction(Action.Pod.Send);
  if (!caller) return { denied: true };
  await deps.confirm?.(input.eventId);
  const result = podEventReprocessResultSchema.parse(
    await deps.rpc(ServiceRpc.PodEventReprocess, {
      p_event: input.eventId,
      p_actor: caller.userId,
      p_reason: input.reason,
      p_attempts: input.attempts,
      p_expected_livemode: deps.expectedLivemode(),
    }),
  );
  return { denied: false, state: result.state };
}
