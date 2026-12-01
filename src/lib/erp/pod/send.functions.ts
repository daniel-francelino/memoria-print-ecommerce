import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { signUrls } from "@/lib/shared/media/signing";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { denied, fail, invalid, type Result } from "@/lib/shared/server-utils";
import { ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import { PodResolutionCode, PodResolutionError } from "./quote-refresh";
import { runPodSend } from "./send";
import { podSendInput } from "./send-schemas";
import {
  type PodBlocker,
  POD_PRINT_URL_SECONDS,
  PodSendOutcomeKind,
  podBlockerLabels,
  type PodSendOutcome,
} from "./send-types";

export type PodSendView = {
  state:
    | typeof PodSendOutcomeKind.Sent
    | typeof PodSendOutcomeKind.InProgress
    | typeof PodSendOutcomeKind.Unconfirmed;
  referenceId: string;
};

const blockerMessage = (codes: string[]) =>
  codes
    .map((code) => podBlockerLabels[code as PodBlocker] ?? code)
    .slice(0, 5)
    .join(" ");

const FAILURE_FALLBACK =
  "O fornecedor de impressão não aceitou o pedido. Confira o estado e tente de novo.";

export const toResult = (outcome: PodSendOutcome): Result<{ view: PodSendView }> => {
  if (outcome.kind === PodSendOutcomeKind.Blocked) return invalid(blockerMessage(outcome.blockers));
  if (outcome.kind === PodSendOutcomeKind.Failed) {
    return {
      ok: false,
      code: "unavailable",
      message: dbErrorMessage(outcome.errorKey, FAILURE_FALLBACK),
    };
  }
  return { ok: true, view: { state: outcome.kind, referenceId: outcome.referenceId } };
};

export const sendOrderToProvider = createServerFn({ method: "POST" })
  .validator(podSendInput)
  .handler(async ({ data }): Promise<Result<{ view: PodSendView }>> => {
    const caller = await requireActionServer(Action.Pod.Send);
    if (!caller) return denied;

    try {
      const outcome = await runPodSend(
        {
          rpc: (name, args) => serviceRpc(name, args),
          actorId: caller.userId,
          signUrl: async (key) =>
            (await signUrls(caller, [key], POD_PRINT_URL_SECONDS)).get(key) ?? null,
          resolveProvider: async (code): Promise<PodProvider> => {
            const { data: row, error } = await caller.supabase
              .from("pod_providers")
              .select("active")
              .eq("code", code)
              .maybeSingle();
            if (error) throw new PodResolutionError(PodResolutionCode.NotConfigured);
            const { podProviderFor } = await import("./provider-factory.server");
            return podProviderFor(code, row);
          },
        },
        data,
      );
      return toResult(outcome);
    } catch (error) {
      if (error instanceof ServiceRpcError) {
        return fail(error, "Não foi possível enviar o pedido à produção.");
      }
      logError("pod send failed", error instanceof Error ? error.name : "unknown");
      return {
        ok: false,
        code: "unavailable",
        message: "Não foi possível enviar o pedido à produção.",
      };
    }
  });
