import { createServerFn } from "@tanstack/react-start";
import { listAwaitingSchema, resolveAwaitingSchema } from "@/lib/erp/orders/awaiting-schemas";
import {
  AWAITING_REVIEW_LIMIT,
  type AwaitingOrder,
  type AwaitingResolution,
  type AwaitingReview,
  type ReviewKind,
} from "@/lib/erp/orders/awaiting-types";
import { UNPAID_ORDER_STATUSES, type OrderStatus } from "@/lib/erp/orders/types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import {
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";

type MarketEmbed = { name: string };
type CheckoutEmbed = { expires_at: string; markets: MarketEmbed | MarketEmbed[] | null };

const one = <T>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

export const listAwaitingOrders = createServerFn({ method: "GET" })
  .validator(listAwaitingSchema)
  .handler(async ({ data }): Promise<Result<Page<AwaitingOrder>>> => {
    const caller = await requireActionServer(Action.Orders.ViewAwaiting);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("orders")
      .select(
        "id, public_code, number, status, created_at, currency, shop_checkouts(expires_at, markets(name))",
        { count: "exact" },
      )
      .range(from, to);

    query =
      data.status === "all"
        ? query.in("status", [...UNPAID_ORDER_STATUSES])
        : query.eq("status", data.status);

    const search = cleanSearch(data.search);
    if (search) query = query.ilike("public_code", `%${search}%`);

    const { data: rows, count, error } = await query.order("created_at", { ascending: false });
    if (error) return fail(error, "Não foi possível carregar as encomendas aguardando pagamento.");

    const ids = rows.map((row) => row.id);
    const totals = new Map<string, number>();
    if (ids.length > 0) {
      const { data: found } = await caller.supabase
        .from("order_totals")
        .select("order_id, agreed_cents")
        .in("order_id", ids);
      for (const row of found ?? []) {
        totals.set(row.order_id as string, Number(row.agreed_cents ?? 0));
      }
    }

    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: count ?? 0,
      rows: rows.map((row) => {
        const checkout = one(row.shop_checkouts as CheckoutEmbed | CheckoutEmbed[] | null);
        return {
          id: row.id,
          publicCode: row.public_code,
          number: row.number,
          status: row.status as OrderStatus,
          createdAt: row.created_at,
          expiresAt: checkout?.expires_at ?? null,
          marketName: one(checkout?.markets)?.name ?? null,
          totalCents: totals.get(row.id) ?? 0,
          currency: row.currency,
        };
      }),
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
