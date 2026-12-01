import { createServerFn } from "@tanstack/react-start";
import { executeGatewayRefund, RefundErrorKey } from "@/lib/erp/payments/gateway/refunds/execute";
import { resolveStripeSecretKey } from "@/lib/erp/payments/gateway/webhook/ingest";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  readProcessEnv,
  ServiceRpcError,
  serviceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { runReturnRefund } from "./refund";
import {
  returnCloseInput,
  returnDecideInput,
  returnListInput,
  returnOpenInput,
  returnReceiveInput,
  returnRefundInput,
} from "./schemas";
import type { ReturnBearer, ReturnRow, ReturnState } from "./types";

const LIST_ERROR = "Não foi possível carregar as devoluções.";
const SAVE_ERROR = "Não foi possível salvar a devolução.";
const REFUND_ERROR = "Não foi possível pedir o reembolso.";

export const listOrderReturns = createServerFn({ method: "GET" })
  .validator(returnListInput)
  .handler(async ({ data }): Promise<Result<{ rows: ReturnRow[] }>> => {
    const caller = await requireActionServer(Action.Returns.View);
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase
      .from("return_requests")
      .select(
        "id, state, reason, country, currency, lines_cents, refund_cents, shipping_cost_bearer, decision_note, requested_at, version, return_request_items(order_item_id, quantity, value_cents)",
      )
      .eq("order_id", data.orderId)
      .order("requested_at", { ascending: false });
    if (error) return fail(error, LIST_ERROR);
    return {
      ok: true,
      rows: (rows ?? []).map((row) => ({
        id: row.id,
        state: row.state as ReturnState,
        reason: row.reason,
        country: row.country,
        currency: row.currency,
        linesCents: Number(row.lines_cents),
        refundCents: row.refund_cents === null ? null : Number(row.refund_cents),
        shippingCostBearer: row.shipping_cost_bearer as ReturnBearer | null,
        decisionNote: row.decision_note,
        requestedAt: row.requested_at,
        version: row.version,
        items: row.return_request_items.map((item) => ({
          orderItemId: item.order_item_id,
          quantity: item.quantity,
          valueCents: Number(item.value_cents),
        })),
      })),
    };
  });

export const openReturn = createServerFn({ method: "POST" })
  .validator(returnOpenInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Returns.Decide);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("return_request_open", {
      p_order: data.orderId,
      p_reason: data.reason,
      p_items: data.items,
    });
    return error ? fail(error, SAVE_ERROR) : { ok: true };
  });

export const decideReturn = createServerFn({ method: "POST" })
  .validator(returnDecideInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Returns.Decide);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("return_request_decide", {
      p_id: data.returnId,
      p_version: data.version,
      p_approve: data.approve,
      p_note: data.note,
      p_bearer: data.approve ? data.bearer : null,
      p_refund_cents: data.approve ? data.refundCents : null,
    });
    return error ? fail(error, SAVE_ERROR) : { ok: true };
  });

export const receiveReturn = createServerFn({ method: "POST" })
  .validator(returnReceiveInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Returns.Decide);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("return_request_receive", {
      p_id: data.returnId,
      p_version: data.version,
      p_note: data.note,
    });
    return error ? fail(error, SAVE_ERROR) : { ok: true };
  });

export const closeReturn = createServerFn({ method: "POST" })
  .validator(returnCloseInput)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Returns.Decide);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("return_request_close", {
      p_id: data.returnId,
      p_version: data.version,
      p_note: data.note,
    });
    return error ? fail(error, SAVE_ERROR) : { ok: true };
  });

export const refundReturn = createServerFn({ method: "POST" })
  .validator(returnRefundInput)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ state: string; capped: boolean; verifying: boolean; notice: string | null }>
    > => {
      const caller = await requireActionServer(Action.Returns.Decide);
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
        const { refund, target } = await runReturnRefund(
          {
            rpc,
            actorId: caller.userId,
            refund: (input) =>
              executeGatewayRefund(
                { gateway, rpc, actorId: caller.userId, now: () => new Date() },
                input,
              ),
          },
          data.returnId,
        );
        if (!refund.ok) return refund;
        return {
          ok: true,
          state: refund.state,
          capped: target.capped,
          verifying: refund.verifying,
          notice: refund.notice,
        };
      } catch (error) {
        if (error instanceof ServiceRpcError) return fail(error, REFUND_ERROR);
        logError("return refund failed", error instanceof Error ? error.name : "unknown");
        return { ok: false, code: "unavailable", message: REFUND_ERROR };
      }
    },
  );
