import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/auth/server-guards";
import { cleanSearch, denied, fail, rangeOf, type Page, type Result } from "@/lib/server-utils";

import {
  listPaymentsSchema,
  listReceivablesSchema,
  receivableRefSchema,
  refundSchema,
  registerPaymentsSchema,
  reverseSchema,
} from "./schemas";
import type {
  Installment,
  PaymentKind,
  PaymentMethod,
  PaymentMovement,
  Receivable,
  ReceivableDetail,
  ReceivableStatus,
} from "./types";

const num = (value: unknown) => Number(value ?? 0);

const toReceivable = (row: Record<string, unknown>): Receivable => ({
  id: row["receivable_id"] as string,
  orderId: row["order_id"] as string | null,
  orderNumber: (row["order_number"] as string | null) ?? null,
  saleId: row["sale_id"] as string | null,
  saleNumber: (row["sale_number"] as string | null) ?? null,
  customerName: (row["customer_name"] as string | null) ?? null,
  dueCents: num(row["due_cents"]),
  receivedCents: num(row["received_cents"]),
  toCollectCents: num(row["to_collect_cents"]),
  toRefundCents: num(row["to_refund_cents"]),
  status: row["status"] as ReceivableStatus,
  overdue: Boolean(row["overdue"]),
  nextDueDate: (row["next_due_date"] as string | null) ?? null,
});

const toMovement = (row: Record<string, unknown>, reversedIds: Set<string>): PaymentMovement => ({
  id: row["id"] as string,
  receivableId: row["receivable_id"] as string,
  kind: row["kind"] as PaymentKind,
  method: row["method"] as PaymentMethod,
  amountCents: num(row["amount_cents"]),
  effectCents: num(row["effect_cents"]),
  effectiveDate: row["effective_date"] as string,
  tenderedCents: row["tendered_cents"] === null ? null : num(row["tendered_cents"]),
  reference: row["reference"] as string | null,
  reason: row["reason"] as string | null,
  originalId: row["original_id"] as string | null,
  reversed: reversedIds.has(row["id"] as string),
  recordedAt: row["recorded_at"] as string,
});

const OVERVIEW_MATCH = (search: string) =>
  `customer_name.ilike.%${search}%,order_number.ilike.%${search}%,sale_number.ilike.%${search}%`;

export const listReceivables = createServerFn({ method: "GET" })
  .validator(listReceivablesSchema)
  .handler(async ({ data }): Promise<Result<Page<Receivable>>> => {
    const caller = await requireActionServer("payments.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("receivable_overview")
      .select("*", { count: "exact" })
      .order("next_due_date", { ascending: true, nullsFirst: false })
      .range(from, to);

    if (data.view === "to_collect") query = query.gt("to_collect_cents", 0);
    if (data.view === "to_refund") query = query.gt("to_refund_cents", 0);
    if (data.overdueOnly) query = query.eq("overdue", true);

    const search = cleanSearch(data.search);
    if (search) query = query.or(OVERVIEW_MATCH(search));

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as contas a receber.");
    return {
      ok: true,
      total: count ?? 0,
      rows: ((rows ?? []) as Record<string, unknown>[]).map(toReceivable),
    };
  });

export type PaymentRow = PaymentMovement & { who: string; origin: string };

/** Money movements (receipts, refunds, reversals) with the account they belong to. */
export const listPayments = createServerFn({ method: "GET" })
  .validator(listPaymentsSchema)
  .handler(async ({ data }): Promise<Result<Page<PaymentRow>>> => {
    const caller = await requireActionServer("payments.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("payments")
      .select("*", { count: "exact" })
      .order("effective_date", { ascending: false })
      .order("recorded_at", { ascending: false })
      .range(from, to);

    if (data.method) query = query.eq("method", data.method);
    if (data.from) query = query.gte("effective_date", data.from);
    if (data.to) query = query.lte("effective_date", data.to);

    const search = cleanSearch(data.search);
    if (search) {
      const { data: matches } = await caller.supabase
        .from("receivable_overview")
        .select("receivable_id")
        .or(OVERVIEW_MATCH(search))
        .limit(100);
      const ids = (matches ?? []).map((row) => row.receivable_id as string);
      query = query.or(
        ids.length > 0
          ? `reference.ilike.%${search}%,receivable_id.in.(${ids.join(",")})`
          : `reference.ilike.%${search}%`,
      );
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar os movimentos.");

    const list = (rows ?? []) as Record<string, unknown>[];
    const receivableIds = [...new Set(list.map((row) => row["receivable_id"] as string))];
    const paymentIds = list.map((row) => row["id"] as string);
    const [overview, reversals] = await Promise.all([
      receivableIds.length
        ? caller.supabase
            .from("receivable_overview")
            .select("receivable_id, customer_name, order_number, sale_number")
            .in("receivable_id", receivableIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      paymentIds.length
        ? caller.supabase
            .from("payments")
            .select("original_id")
            .eq("kind", "reversal")
            .in("original_id", paymentIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);
    const reversed = new Set((reversals.data ?? []).map((row) => row["original_id"] as string));
    const info = new Map(
      ((overview.data ?? []) as Record<string, unknown>[]).map((row) => [
        row["receivable_id"] as string,
        row,
      ]),
    );

    return {
      ok: true,
      total: count ?? 0,
      rows: list.map((row) => {
        const meta = info.get(row["receivable_id"] as string);
        return {
          ...toMovement(row, reversed),
          who: (meta?.["customer_name"] as string | null) ?? "Sem cliente",
          origin: ((meta?.["order_number"] ?? meta?.["sale_number"]) as string | null) ?? "—",
        };
      }),
    };
  });

/** The account of an order or sale with its plan and movements; `null` when none exists yet. */
export const getReceivable = createServerFn({ method: "GET" })
  .validator(receivableRefSchema)
  .handler(async ({ data }): Promise<Result<{ receivable: ReceivableDetail | null }>> => {
    const caller = await requireActionServer("payments.view");
    if (!caller) return denied;

    let query = caller.supabase.from("receivable_overview").select("*");
    if (data.id) query = query.eq("receivable_id", data.id);
    else if (data.orderId) query = query.eq("order_id", data.orderId);
    else if (data.saleId) query = query.eq("sale_id", data.saleId);
    else return { ok: true, receivable: null };

    const { data: row, error } = await query.maybeSingle();
    if (error) return fail(error, "Não foi possível carregar os pagamentos.");
    if (!row) return { ok: true, receivable: null };
    const receivable = toReceivable(row as Record<string, unknown>);

    const [installments, movements] = await Promise.all([
      caller.supabase
        .from("installment_status")
        .select("id, label, amount_cents, paid_cents, due_date, position")
        .eq("receivable_id", receivable.id)
        .order("position"),
      caller.supabase
        .from("payments")
        .select("*")
        .eq("receivable_id", receivable.id)
        .order("recorded_at", { ascending: false }),
    ]);
    const failure = installments.error ?? movements.error;
    if (failure) return fail(failure, "Não foi possível carregar os pagamentos.");

    const movementRows = (movements.data ?? []) as Record<string, unknown>[];
    const reversedIds = new Set(
      movementRows
        .filter((item) => item["kind"] === "reversal")
        .map((item) => item["original_id"] as string),
    );

    return {
      ok: true,
      receivable: {
        ...receivable,
        installments: (installments.data ?? []).map(
          (item): Installment => ({
            id: item.id as string,
            label: item.label as Installment["label"],
            amountCents: num(item.amount_cents),
            paidCents: num(item.paid_cents),
            dueDate: item.due_date as string,
          }),
        ),
        movements: movementRows.map((item) => toMovement(item, reversedIds)),
      },
    };
  });

export const registerPayments = createServerFn({ method: "POST" })
  .validator(registerPaymentsSchema)
  .handler(async ({ data }): Promise<Result<{ batchId: string }>> => {
    const caller = await requireActionServer("payments.register");
    if (!caller) return denied;

    const { data: batch, error } = await caller.supabase.rpc("register_payments", {
      p_receivable: data.receivableId,
      p_lines: data.lines.map((line) => ({
        method: line.method,
        amountCents: line.amountCents,
        verified: line.verified ?? false,
        tenderedCents: line.tenderedCents ?? null,
        reference: line.reference ?? null,
        effectiveDate: line.effectiveDate ?? null,
      })),
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registar o pagamento.");
    return { ok: true, batchId: batch as string };
  });

export const refundPayment = createServerFn({ method: "POST" })
  .validator(refundSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("payments.refund");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("refund_payment", {
      p_receivable: data.receivableId,
      p_amount: data.amountCents,
      p_method: data.method,
      p_date: data.date ?? null,
      p_reason: data.reason,
      p_original: data.originalId ?? null,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registar o reembolso.");
    return { ok: true };
  });

export const reversePayment = createServerFn({ method: "POST" })
  .validator(reverseSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("payments.delete");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("reverse_payment", {
      p_payment: data.paymentId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível estornar o movimento.");
    return { ok: true };
  });
