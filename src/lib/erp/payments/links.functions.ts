import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { gatewayIndicatorSchema, paymentExceptionsSchema, resolveExceptionSchema } from "./schemas";
import {
  GatewayIndicator,
  type GatewayIndicatorRow,
  type PaymentExceptionKind,
  type PaymentExceptionReason,
  type PaymentExceptionRow,
  type PaymentSessionState,
} from "./types";

const num = (value: unknown) => Number(value ?? 0);

const toIndicator = (row: Record<string, unknown>): GatewayIndicatorRow => ({
  receivableId: row["receivable_id"] as string,
  indicator: (row["indicator"] as GatewayIndicator | null) ?? GatewayIndicator.Idle,
  sessionState: (row["session_state"] as PaymentSessionState | null) ?? null,
  sessionProvider: (row["session_provider"] as string | null) ?? null,
  sessionAmountCents:
    row["session_amount_cents"] === null ? null : num(row["session_amount_cents"]),
  sessionCurrency: (row["session_currency"] as string | null) ?? null,
  sessionExpiresAt: (row["session_expires_at"] as string | null) ?? null,
  openExceptions: num(row["open_exceptions"]),
  openRefunds: num(row["open_refunds"]),
  openRefundCents: num(row["open_refund_cents"]),
  openDisputes: num(row["open_disputes"]),
  lostDisputes: num(row["lost_disputes"]),
});

export const getGatewayIndicator = createServerFn({ method: "GET" })
  .validator(gatewayIndicatorSchema)
  .handler(async ({ data }): Promise<Result<{ indicator: GatewayIndicatorRow | null }>> => {
    const caller = await requireActionServer(Action.Payments.View);
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("receivable_gateway_indicator")
      .select("*")
      .eq("receivable_id", data.receivableId)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar o pagamento por link.");
    return { ok: true, indicator: row ? toIndicator(row) : null };
  });

export const listPaymentExceptions = createServerFn({ method: "GET" })
  .validator(paymentExceptionsSchema)
  .handler(async ({ data }): Promise<Result<{ rows: PaymentExceptionRow[] }>> => {
    const caller = await requireActionServer(Action.Payments.View);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase.rpc("payment_exceptions_open_list", {
      p_receivable: data.receivableId ?? null,
    });
    if (error) return fail(error, "Não foi possível carregar as exceções de pagamento.");
    return {
      ok: true,
      rows: (rows ?? []).map((row) => ({
        id: row.exception_id,
        kind: row.kind as PaymentExceptionKind,
        reason: row.reason as PaymentExceptionReason | null,
        receivableId: row.receivable_id,
        orderNumber: row.order_number,
        saleNumber: row.sale_number,
        customerName: row.customer_name,
        createdAt: row.created_at,
      })),
    };
  });

export const resolvePaymentException = createServerFn({ method: "POST" })
  .validator(resolveExceptionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Payments.Resolve);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("payment_exception_resolve_staff", {
      p_exception: data.exceptionId,
      p_resolution: data.resolution,
    });
    if (error) return fail(error, "Não foi possível resolver a exceção.");
    return { ok: true };
  });
