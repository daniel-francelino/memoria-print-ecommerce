import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { signUrls } from "@/lib/shared/media/signing";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import { PodResolutionCode, PodResolutionError } from "./quote-refresh";
import { runPodResend } from "./resend";
import { toResult, type PodSendView } from "./send.functions";
import { podResendInput } from "./send-schemas";
import { POD_PRINT_URL_SECONDS } from "./send-types";

const RESEND_ERROR = "Não foi possível reenviar o pedido à produção.";

export const resendOrderToProvider = createServerFn({ method: "POST" })
  .validator(podResendInput)
  .handler(async ({ data }): Promise<Result<{ view: PodSendView }>> => {
    const caller = await requireActionServer(Action.Pod.Send);
    if (!caller) return denied;

    try {
      const outcome = await runPodResend(
        {
          rpc: (name, args) => serviceRpc(name, args),
          actorId: caller.userId,
          signUrl: async (key) =>
            (await signUrls(caller, [key], POD_PRINT_URL_SECONDS)).get(key) ?? null,
          now: () => new Date(),
          loadAttempt: async (orderId) => {
            const { data: row, error } = await caller.supabase
              .from("pod_orders")
              .select("id, provider, reference_id, state, version, external_id, updated_at")
              .eq("order_id", orderId)
              .order("attempt_no", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (error) throw error;
            if (!row) return null;
            return {
              id: row.id,
              provider: row.provider,
              referenceId: row.reference_id,
              state: row.state,
              version: row.version,
              externalId: row.external_id,
              failedAt: row.updated_at,
            };
          },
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
        { orderId: data.orderId, reason: data.reason },
      );
      return toResult(outcome);
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, RESEND_ERROR);
      logError("pod resend failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: RESEND_ERROR };
    }
  });
