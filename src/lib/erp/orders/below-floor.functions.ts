import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

const BELOW_FLOOR_ERROR = "Não foi possível verificar a margem do pedido.";

const orderBelowFloorInput = z.object({ orderId: z.string().uuid() });

export const getOrderBelowFloor = createServerFn({ method: "GET" })
  .validator(orderBelowFloorInput)
  .handler(async ({ data }): Promise<Result<{ belowFloor: boolean }>> => {
    const caller = await requireActionServer(Action.Costs.View);
    if (!caller) return denied;
    const { data: flagged, error } = await caller.supabase.rpc("order_below_floor", {
      p_order: data.orderId,
    });
    if (error) return fail(error, BELOW_FLOOR_ERROR);
    return { ok: true, belowFloor: flagged === true };
  });
