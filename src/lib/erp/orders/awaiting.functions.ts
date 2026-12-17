import { createServerFn } from "@tanstack/react-start";
import { listAwaitingSchema, resolveAwaitingSchema } from "@/lib/erp/orders/awaiting-schemas";
import {
  AWAITING_REVIEW_LIMIT,
  AwaitingTab,
  type AwaitingOrder,
  type AwaitingResolution,
  type AwaitingReview,
  type ReviewKind,
} from "@/lib/erp/orders/awaiting-types";
import type { OrderStatus } from "@/lib/erp/orders/types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { cleanSearch, denied, fail, type Page, type Result } from "@/lib/shared/server-utils";

export const listAwaitingOrders = createServerFn({ method: "GET" })
  .validator(listAwaitingSchema)
  .handler(async ({ data }): Promise<Result<Page<AwaitingOrder>>> => {
    const caller = await requireActionServer(Action.Orders.ViewAwaiting);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase.rpc("shop_awaiting_orders_list", {
      p_status: data.status === AwaitingTab.All ? null : data.status,
      p_search: cleanSearch(data.search) || null,
      p_limit: data.pageSize,
      p_offset: (data.page - 1) * data.pageSize,
    });
    if (error) return fail(error, "Não foi possível carregar as encomendas aguardando pagamento.");

    let total = Number(rows[0]?.total_count ?? 0);
    if (rows.length === 0 && data.page > 1) {
      const { data: first } = await caller.supabase.rpc("shop_awaiting_orders_list", {
        p_status: data.status === AwaitingTab.All ? null : data.status,
        p_search: cleanSearch(data.search) || null,
        p_limit: 1,
        p_offset: 0,
      });
      total = Number(first?.[0]?.total_count ?? 0);
    }

    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total,
      rows: rows.map((row) => ({
        id: row.order_id,
        publicCode: row.public_code,
        number: row.number,
        status: row.status as OrderStatus,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        marketName: row.market_name,
        totalCents: Number(row.total_cents),
        currency: row.currency,
      })),
    };
  });

export const listAwaitingReviews = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ rows: AwaitingReview[]; canResolve: boolean }>> => {
    const caller = await requireActionServer([
      Action.Orders.ViewAwaiting,
      Action.Orders.ResolveAwaiting,
    ]);
    if (!caller) return denied;

    const { data, error } = await caller.supabase.rpc("shop_checkout_review_list", {
      p_limit: AWAITING_REVIEW_LIMIT,
    });
    if (error) return fail(error, "Não foi possível carregar os pagamentos em revisão.");

    const { data: allowed } = await caller.supabase.rpc("has_action", {
      p_action: Action.Orders.ResolveAwaiting,
    });

    return {
      ok: true,
      canResolve: allowed === true,
      rows: data.map((row) => ({
        exceptionId: row.exception_id,
        kind: row.kind as ReviewKind,
        checkoutId: row.checkout_id,
        orderId: row.order_id,
        orderCode: row.order_code,
        orderNumber: row.order_number,
        orderStatus: row.order_status as OrderStatus,
        buyerName: row.buyer_name,
        buyerEmail: row.buyer_email,
        totalCents: Number(row.total_cents),
        currency: row.currency,
        receivedCents: row.received_cents === null ? null : Number(row.received_cents),
        checkoutState: row.checkout_state,
        openedAt: row.opened_at,
      })),
    };
  },
);

export const resolveAwaitingReview = createServerFn({ method: "POST" })
  .validator(resolveAwaitingSchema)
  .handler(async ({ data }): Promise<Result<{ resolution: AwaitingResolution }>> => {
    const caller = await requireActionServer(Action.Orders.ResolveAwaiting);
    if (!caller) return denied;

    const { data: result, error } = await caller.supabase.rpc("shop_checkout_review_resolve", {
      p_checkout: data.checkoutId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível resolver o pagamento em revisão.");

    const body = (result ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      resolution: {
        orderCode: String(body["orderCode"] ?? ""),
        closed: body["closed"] === true,
        receivedCents: body["receivedCents"] == null ? null : Number(body["receivedCents"]),
      },
    };
  });
