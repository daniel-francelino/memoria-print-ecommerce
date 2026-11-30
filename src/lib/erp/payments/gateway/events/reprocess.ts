import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import { GatewayEventState } from "@/lib/shared/payments/records";
import { fail, notFound, type Result } from "@/lib/shared/server-utils";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

const LOG_TAG = "reprocess_event";
const EXPIRE_SIBLINGS_FAILED = "expire_siblings_failed";

export type EventRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export const EVENT_NOT_FOUND_MESSAGE = "Evento do gateway de pagamento não encontrado.";
export const EVENT_PROCESS_FAILED_MESSAGE =
  "Não foi possível reprocessar o evento. Tente de novo em instantes.";

const SETTLED_STATES: ReadonlySet<string> = new Set([
  GatewayEventState.Processed,
  GatewayEventState.Ignored,
]);

export type ReprocessDeps = {
  readState: (eventId: string) => Promise<GatewayEventState | null>;
  rpc: EventRpc;
  expectedLivemode: boolean;
  expireSiblings?: (outcome: unknown) => Promise<void>;
};

export type ReprocessSummary = { state: GatewayEventState; changed: boolean };

const outcomeSchema = z.object({ state: z.nativeEnum(GatewayEventState) });

export async function reprocessGatewayEvent(
  deps: ReprocessDeps,
  eventId: string,
): Promise<Result<ReprocessSummary>> {
  const current = await deps.readState(eventId);
  if (current === null) return notFound(EVENT_NOT_FOUND_MESSAGE);
  if (SETTLED_STATES.has(current)) return { ok: true, state: current, changed: false };

  try {
    const raw = await deps.rpc(ServiceRpc.GatewayEventProcess, {
      p_event: eventId,
      p_expected_livemode: deps.expectedLivemode,
    });
    const outcome = outcomeSchema.parse(raw);
    try {
      await deps.expireSiblings?.(raw);
    } catch {
      logError(LOG_TAG, EXPIRE_SIBLINGS_FAILED);
    }
    return { ok: true, state: outcome.state, changed: outcome.state !== current };
  } catch (error) {
    return fail(
      { message: error instanceof Error ? error.message : EVENT_PROCESS_FAILED_MESSAGE },
      EVENT_PROCESS_FAILED_MESSAGE,
    );
  }
}
