import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { ServiceRpc, ServiceRpcError, serviceRpc } from "@/lib/shared/supabase/service.server";
import { podExceptionOpenInput, podExceptionTextInput } from "./exceptions-schemas";
import {
  POD_EXCEPTION_OPEN_LIMIT,
  POD_EXCEPTION_RECENT_LIMIT,
  PodExceptionState,
  podExceptionRecordSchema,
  podExceptionResultOf,
  podExceptionRowSchema,
  podExceptionViewOf,
  type PodExceptionList,
  type PodExceptionResult,
} from "./exceptions-types";

const LIST_ERROR = "Não foi possível carregar as ocorrências de entrega.";
const WRITE_ERROR = "Não foi possível registrar a ocorrência.";
const COLUMNS =
  "id, order_id, kind, state, carrier, note, action_log, opened_at, resolved_at, version";

const requireViewer = async () => {
  const viewer = await requireActionServer(Action.Shop.View);
  if (!viewer) return null;
  return requireActionServer(Action.Pod.View);
};

export const listPodExceptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<PodExceptionList>> => {
    const caller = await requireViewer();
    if (!caller) return denied;

    const [open, recent] = await Promise.all([
      caller.supabase
        .from("pod_exceptions")
        .select(COLUMNS)
        .eq("state", PodExceptionState.Open)
        .order("opened_at", { ascending: true })
        .limit(POD_EXCEPTION_OPEN_LIMIT),
      caller.supabase
        .from("pod_exceptions")
        .select(COLUMNS)
        .eq("state", PodExceptionState.Resolved)
        .order("resolved_at", { ascending: false })
        .limit(POD_EXCEPTION_RECENT_LIMIT),
    ]);
    if (open.error) return fail(open.error, LIST_ERROR);
    if (recent.error) return fail(recent.error, LIST_ERROR);

    const parsedOpen = (open.data ?? []).map((row) => podExceptionRowSchema.parse(row));
    const parsedRecent = (recent.data ?? []).map((row) => podExceptionRowSchema.parse(row));
    const orderIds = [...new Set([...parsedOpen, ...parsedRecent].map((row) => row.order_id))];
    if (orderIds.length === 0) return { ok: true, open: [], recent: [] };

    const { data, error } = await caller.supabase
      .from("shop_order_overview")
      .select("order_id, order_number")
      .in("order_id", orderIds);
    if (error) return fail(error, LIST_ERROR);
    const numbers = new Map((data ?? []).map((row) => [row.order_id, row.order_number]));
    const viewOf = (row: (typeof parsedOpen)[number]) =>
      podExceptionViewOf(row, numbers.get(row.order_id) ?? "");
    return { ok: true, open: parsedOpen.map(viewOf), recent: parsedRecent.map(viewOf) };
  },
);

const runWrite = async (
  call: (userId: string) => Promise<unknown>,
): Promise<Result<{ view: PodExceptionResult }>> => {
  const caller = await requireActionServer(Action.Pod.Send);
  if (!caller) return denied;
  try {
    const record = podExceptionRecordSchema.parse(await call(caller.userId));
    return { ok: true, view: podExceptionResultOf(record) };
  } catch (error) {
    if (error instanceof ServiceRpcError) return fail(error, WRITE_ERROR);
    logError("pod exception write failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "unavailable", message: WRITE_ERROR };
  }
};

export const openPodException = createServerFn({ method: "POST" })
  .validator(podExceptionOpenInput)
  .handler(({ data }) =>
    runWrite((userId) =>
      serviceRpc(ServiceRpc.PodExceptionOpen, {
        p_order_number: data.orderNumber,
        p_kind: data.kind,
        p_actor: userId,
        p_reason: data.reason,
        p_tracking_url: data.trackingUrl,
      }),
    ),
  );

export const addPodExceptionNote = createServerFn({ method: "POST" })
  .validator(podExceptionTextInput)
  .handler(({ data }) =>
    runWrite((userId) =>
      serviceRpc(ServiceRpc.PodExceptionNote, {
        p_exception: data.exceptionId,
        p_version: data.version,
        p_actor: userId,
        p_text: data.text,
      }),
    ),
  );

export const resolvePodException = createServerFn({ method: "POST" })
  .validator(podExceptionTextInput)
  .handler(({ data }) =>
    runWrite((userId) =>
      serviceRpc(ServiceRpc.PodExceptionResolve, {
        p_exception: data.exceptionId,
        p_version: data.version,
        p_actor: userId,
        p_text: data.text,
      }),
    ),
  );
