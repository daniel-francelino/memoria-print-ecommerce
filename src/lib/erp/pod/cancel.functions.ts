import { createServerFn } from "@tanstack/react-start";
import { executeGatewayRefund, RefundErrorKey } from "@/lib/erp/payments/gateway/refunds/execute";
import { resolveStripeSecretKey } from "@/lib/erp/payments/gateway/webhook/ingest";
import { Action } from "@/lib/shared/auth/actions";
import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  readProcessEnv,
  ServiceRpcError,
  serviceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { runPodCancel, runPodCancelRefund, runPodCancelReset } from "./cancel";
import { podCancelInput, podCancelRefundInput, podCancelResetInput } from "./cancel-schemas";
import {
  POD_CANCEL_LIST_LIMIT,
  POD_CANCEL_RECENT_LIMIT,
  PodCancelKind,
  PodCancelState,
  type PodCancelRefundView,
  type PodCancelRows,
  type PodCancelView,
} from "./cancel-types";
import { PodResolutionCode, PodResolutionError } from "./quote-refresh";

const LIST_ERROR = "Não foi possível carregar os pedidos cancelados na Gelato.";
const CANCEL_ERROR = "Não foi possível cancelar o pedido na Gelato.";
const REFUND_ERROR = "Não foi possível pedir o reembolso.";
const LIVE_STATES = [
  PodCancelState.Submitted,
  PodCancelState.Accepted,
  PodCancelState.CancelRequested,
];

const requireViewer = async () => {
  const viewer = await requireActionServer(Action.Shop.View);
  if (!viewer) return null;
  return requireActionServer(Action.Pod.View);
};

const rowOf = (
  row: {
    id: string;
    order_id: string;
    reference_id: string;
    state: string;
    version: number;
    last_error: string | null;
  },
  numbers: Map<string | null, { number: string | null; status: string | null }>,
) => ({
  id: row.id,
  orderId: row.order_id,
  orderStatus: numbers.get(row.order_id)?.status ?? "",
  orderNumber: numbers.get(row.order_id)?.number ?? "",
  referenceId: row.reference_id,
  state: row.state as PodCancelState,
  version: row.version,
  lastError: row.last_error,
});

export const listPodCancelRows = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<PodCancelRows>> => {
    const caller = await requireViewer();
    if (!caller) return denied;

    const columns = "id, order_id, reference_id, state, version, last_error";
    const [live, recent] = await Promise.all([
      caller.supabase
        .from("pod_orders")
        .select(columns)
        .in("state", LIVE_STATES)
        .not("external_id", "is", null)
        .order("sent_at", { ascending: true })
        .limit(POD_CANCEL_LIST_LIMIT),
      caller.supabase
        .from("pod_orders")
        .select(columns)
        .eq("state", PodCancelState.Canceled)
        .not("external_id", "is", null)
        .order("updated_at", { ascending: false })
        .limit(POD_CANCEL_RECENT_LIMIT),
    ]);
    if (live.error) return fail(live.error, LIST_ERROR);
    if (recent.error) return fail(recent.error, LIST_ERROR);

    const fetched = [...(live.data ?? []), ...(recent.data ?? [])];
    if (fetched.length === 0) return { ok: true, rows: [] };
    const { data, error } = await caller.supabase
      .from("shop_order_overview")
      .select("order_id, order_number, order_status")
      .in("order_id", [...new Set(fetched.map((row) => row.order_id))]);
    if (error) return fail(error, LIST_ERROR);
    const numbers = new Map(
      (data ?? []).map((row) => [
        row.order_id,
        { number: row.order_number, status: row.order_status },
      ]),
    );
    return { ok: true, rows: fetched.map((row) => rowOf(row, numbers)) };
  },
);

export const cancelPodOrder = createServerFn({ method: "POST" })
  .validator(podCancelInput)
  .handler(async ({ data }): Promise<Result<{ view: PodCancelView }>> => {
    const caller = await requireActionServer(Action.Pod.Cancel);
    if (!caller) return denied;

    try {
      const outcome = await runPodCancel(
        {
          rpc: (name, args) => serviceRpc(name, args),
          actorId: caller.userId,
          resolveProvider: async (podOrderId): Promise<PodProvider> => {
            const { data: pod, error } = await caller.supabase
              .from("pod_orders")
              .select("provider")
              .eq("id", podOrderId)
              .maybeSingle();
            if (error || !pod) throw new PodResolutionError(PodResolutionCode.NotConfigured);
            const { data: row, error: rowError } = await caller.supabase
              .from("pod_providers")
              .select("active")
              .eq("code", pod.provider)
              .maybeSingle();
            if (rowError) throw new PodResolutionError(PodResolutionCode.NotConfigured);
            const { podProviderFor } = await import("./provider-factory.server");
            return podProviderFor(pod.provider, row);
          },
        },
        data,
      );
      if (outcome.kind === PodCancelKind.NotConfigured) {
        return {
          ok: false,
          code: "unavailable",
          message: dbErrorMessage(outcome.code, CANCEL_ERROR),
        };
      }
      return { ok: true, view: { kind: outcome.kind, referenceId: outcome.referenceId } };
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, CANCEL_ERROR);
      logError("pod cancel failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: CANCEL_ERROR };
    }
  });

export const resetPodCancel = createServerFn({ method: "POST" })
  .validator(podCancelResetInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Pod.Cancel);
    if (!caller) return denied;
    try {
      await runPodCancelReset(
        { rpc: (name, args) => serviceRpc(name, args), actorId: caller.userId },
        data,
      );
      return { ok: true };
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, CANCEL_ERROR);
      logError("pod cancel reset failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: CANCEL_ERROR };
    }
  });

export const refundPodCancel = createServerFn({ method: "POST" })
  .validator(podCancelRefundInput)
  .handler(async ({ data }): Promise<Result<{ view: PodCancelRefundView }>> => {
    const caller = await requireActionServer(Action.Pod.Cancel);
    if (!caller) return denied;
    const refunder = await requireActionServer(Action.Payments.Refund);
    if (!refunder) return denied;

    let secretKey: string;
    try {
      secretKey = resolveStripeSecretKey(readProcessEnv);
    } catch {
      return fail({ message: RefundErrorKey.GatewayUnavailable }, REFUND_ERROR);
    }
    const gateway = createStripeGateway({ secretKey, keepOtherLivemode: true });
    const rpc = (name: ServiceRpcName, args: ServiceRpcArgs) => serviceRpc(name, args);

    try {
      const { refund: result, otherReceipts } = await runPodCancelRefund(
        {
          rpc,
          actorId: caller.userId,
          refund: (input) =>
            executeGatewayRefund(
              { gateway, rpc, actorId: caller.userId, now: () => new Date() },
              input,
            ),
        },
        data,
      );
      if (!result.ok) return result;
      return {
        ok: true,
        view: {
          state: result.state,
          otherReceipts,
          verifying: result.verifying,
          notice: result.notice,
        },
      };
    } catch (error) {
      if (error instanceof ServiceRpcError) return fail(error, REFUND_ERROR);
      logError("pod cancel refund failed", error instanceof Error ? error.name : "unknown");
      return { ok: false, code: "unavailable", message: REFUND_ERROR };
    }
  });
