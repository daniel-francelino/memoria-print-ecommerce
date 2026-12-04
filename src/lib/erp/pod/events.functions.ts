import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import { confirmPodEvent } from "./webhook/confirm";
import { resolveConfirmProvider } from "./webhook/confirm-provider.server";
import { runPodEventReprocess } from "./events";
import {
  podEventHistoryInput,
  podEventHistorySchema,
  podEventReprocessInput,
  type PodEventRow,
} from "./events-types";
import { resolveExpectedPodLivemode } from "./webhook/verifier";

const HISTORY_ERROR = "Não foi possível carregar os eventos da produção.";
const REPROCESS_ERROR = "Não foi possível reprocessar o evento.";

const readEnv = (name: string): string | undefined =>
  typeof process !== "undefined" ? process.env[name] : undefined;

const expectedLivemode = () => {
  const env = resolveExpectedPodLivemode(readEnv);
  if (!env.ok) throw new Error(env.issue);
  return env.livemode;
};

export const listPodEvents = createServerFn({ method: "GET" })
  .validator(podEventHistoryInput)
  .handler(async ({ data }): Promise<Result<{ events: PodEventRow[] }>> => {
    const caller = await requireActionServer(Action.Pod.View);
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("pod_events_history", {
      p_order: data.orderId,
    });
    if (error) return fail(error, HISTORY_ERROR);
    const parsed = podEventHistorySchema.safeParse(rows);
    if (!parsed.success) return { ok: false, code: "unavailable", message: HISTORY_ERROR };
    return { ok: true, events: parsed.data };
  });

export const reprocessPodEvent = createServerFn({ method: "POST" })
  .validator(podEventReprocessInput)
  .handler(async ({ data }): Promise<Result<{ state: string }>> => {
    try {
      const outcome = await runPodEventReprocess(
        {
          requireAction: (action) => requireActionServer(action),
          rpc: (name, args) => serviceRpc(name, args),
          expectedLivemode,
          confirm: (eventId) =>
            confirmPodEvent(
              {
                rpc: (name, args) => serviceRpc(name, args),
                resolveProvider: () => resolveConfirmProvider(readEnv),
              },
              eventId,
            ),
        },
        data,
      );
      if (outcome.denied) return denied;
      return { ok: true, state: outcome.state };
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, REPROCESS_ERROR);
      logError("pod event reprocess failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: REPROCESS_ERROR };
    }
  });
