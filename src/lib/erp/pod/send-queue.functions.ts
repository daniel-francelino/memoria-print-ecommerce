import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { ServiceRpc, ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import {
  POD_QUEUE_LIMIT,
  POD_STUCK_LIMIT,
  PodQueueState,
  podStuckListSchema,
  type PodQueueRows,
  type PodStuckRow,
} from "./send-queue-types";

const QUEUE_ERROR = "Não foi possível carregar a fila de envio.";
const STUCK_ERROR = "Não foi possível carregar os envios sem confirmação.";

const requireQueueAccess = async () => {
  const viewer = await requireActionServer(Action.Shop.View);
  if (!viewer) return null;
  return requireActionServer(Action.Pod.View);
};

const OPEN_STATES = [PodQueueState.Pending, PodQueueState.Submitting, PodQueueState.Failed];

export const listUnsentOrders = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<PodQueueRows>> => {
    const caller = await requireQueueAccess();
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("shop_order_overview")
      .select(
        "order_id, order_number, order_status, country_code, pod_state, ready_auto, ready_manual, send_blockers",
      )
      .eq("paid", true)
      .or(`pod_state.is.null,pod_state.in.(${OPEN_STATES.join(",")})`)
      .order("order_number", { ascending: true })
      .limit(POD_QUEUE_LIMIT + 1);
    if (error) return fail(error, QUEUE_ERROR);
    const fetched = data ?? [];
    const shown = fetched.slice(0, POD_QUEUE_LIMIT);
    const ids = shown.flatMap((row) => (row.order_id ? [row.order_id] : []));
    const flagged = ids.length
      ? await caller.supabase.rpc("orders_below_floor", { p_orders: ids })
      : { data: [], error: null };
    if (flagged.error) return fail(flagged.error, QUEUE_ERROR);
    const belowFloor = new Set(flagged.data ?? []);
    return {
      ok: true,
      truncated: fetched.length > POD_QUEUE_LIMIT,
      rows: shown.map((row) => ({
        orderId: row.order_id ?? "",
        orderNumber: row.order_number ?? "",
        orderStatus: row.order_status ?? "",
        countryCode: row.country_code,
        podState: row.pod_state,
        readyAuto: row.ready_auto === true,
        readyManual: row.ready_manual === true,
        blockers: row.send_blockers ?? [],
        belowFloor: belowFloor.has(row.order_id ?? ""),
      })),
    };
  },
);

export const listStuckSends = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ rows: PodStuckRow[] }>> => {
    const caller = await requireQueueAccess();
    if (!caller) return denied;

    try {
      const stuck = podStuckListSchema.parse(
        await serviceRpc(ServiceRpc.PodSendStuckList, { p_limit: POD_STUCK_LIMIT }),
      );
      if (stuck.length === 0) return { ok: true, rows: [] };
      const { data, error } = await caller.supabase
        .from("shop_order_overview")
        .select("order_id, order_number")
        .in(
          "order_id",
          stuck.map((item) => item.order_id),
        );
      if (error) return fail(error, STUCK_ERROR);
      const numbers = new Map((data ?? []).map((row) => [row.order_id, row.order_number]));
      return {
        ok: true,
        rows: stuck.map((item) => ({
          orderId: item.order_id,
          orderNumber: numbers.get(item.order_id) ?? "",
          ageMinutes: item.age_minutes,
          manual: item.manual,
          lastError: item.last_error,
        })),
      };
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, STUCK_ERROR);
      logError("pod stuck list failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: STUCK_ERROR };
    }
  },
);
