import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { signUrls } from "@/lib/shared/media/signing";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import { PodResolutionCode, PodResolutionError } from "../quote-refresh";
import { toResult, type PodSendView } from "../send.functions";
import { POD_PRINT_URL_SECONDS } from "../send-types";
import { runPodReprint } from "./reprint";
import { podReprintInput, podReprintPreviewInput } from "./schemas";
import { podReprintPreviewSchema, type PodReprintPreview } from "./types";

const PREVIEW_ERROR = "Não foi possível carregar os dados da reimpressão.";
const REPRINT_ERROR = "Não foi possível reimprimir o pedido.";

export const getPodReprintPreview = createServerFn({ method: "GET" })
  .validator(podReprintPreviewInput)
  .handler(async ({ data }): Promise<Result<{ preview: PodReprintPreview }>> => {
    const caller = await requireActionServer(Action.Pod.Reprint);
    if (!caller) return denied;
    const { data: raw, error } = await caller.supabase.rpc("pod_reprint_preview", {
      p_order: data.orderId,
    });
    if (error) return fail(error, PREVIEW_ERROR);
    const parsed = podReprintPreviewSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "unavailable", message: PREVIEW_ERROR };
    const row = parsed.data;
    return {
      ok: true,
      preview: {
        eligible: row.eligible,
        podOrderId: row.pod_order_id ?? null,
        version: row.version ?? null,
        referenceId: row.reference_id ?? null,
        currency: row.currency ?? null,
        estimatedCents: row.estimated_cents ?? null,
        used: row.reprints_used,
        limit: row.reprint_limit,
        blockers: row.blockers,
      },
    };
  });

export const reprintOrderAtProvider = createServerFn({ method: "POST" })
  .validator(podReprintInput)
  .handler(async ({ data }): Promise<Result<{ view: PodSendView }>> => {
    const caller = await requireActionServer(Action.Pod.Reprint);
    if (!caller) return denied;
    const sender = await requireActionServer(Action.Pod.Send);
    if (!sender) return denied;

    try {
      const outcome = await runPodReprint(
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
            const { podProviderFor } = await import("../provider-factory.server");
            return podProviderFor(code, row);
          },
        },
        {
          podOrderId: data.podOrderId,
          version: data.version,
          reasonCode: data.reasonCode,
          bearer: data.bearer,
          note: data.note,
        },
      );
      return toResult(outcome);
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, REPRINT_ERROR);
      logError("pod reprint failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: REPRINT_ERROR };
    }
  });
