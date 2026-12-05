import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { ServiceRpc, ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import { podShipmentInput } from "./shipments-schemas";
import {
  PodShipmentSource,
  podShipmentRecordSchema,
  podShipmentViewOf,
  type PodShipmentView,
} from "./shipments-types";

const FALLBACK = "Não foi possível registrar o envio.";

export const recordPodShipment = createServerFn({ method: "POST" })
  .validator(podShipmentInput)
  .handler(async ({ data }): Promise<Result<{ view: PodShipmentView }>> => {
    const caller = await requireActionServer(Action.Pod.Send);
    if (!caller) return denied;

    try {
      const record = podShipmentRecordSchema.parse(
        await serviceRpc(ServiceRpc.PodShipmentRecord, {
          p_pod_order: data.podOrderId,
          p_version: data.version,
          p_actor: caller.userId,
          p_source: PodShipmentSource.Manual,
          p_carrier: data.carrier,
          p_tracking_code: data.trackingCode,
          p_tracking_url: data.trackingUrl,
          p_items: data.items,
        }),
      );
      return { ok: true, view: podShipmentViewOf(record) };
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, FALLBACK);
      logError("pod shipment record failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: FALLBACK };
    }
  });
