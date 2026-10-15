import { createServerFn } from "@tanstack/react-start";

import { focusIds } from "@/lib/erp/dashboard/focus";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import {
  applySort,
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";

import {
  buyFlagSchema,
  cancelPurchaseSchema,
  createReceivedSchema,
  listPurchasesSchema,
  orderPurchaseSchema,
  purchaseIdSchema,
  receivePurchaseSchema,
  reverseReceiptSchema,
  savePurchaseSchema,
  setExpectedSchema,
} from "./schemas";
import {
  purchaseStateOf,
  type Need,
  type PlacedVia,
  type PurchaseDetail,
  type PurchaseInvoice,
  type PurchaseLine,
  type PurchaseListItem,
  type PurchaseReceipt,
  PurchaseState,
} from "./types";

const num = (value: unknown) => Number(value ?? 0);
const nullable = (value: unknown) => (value === null || value === undefined ? null : Number(value));

const toListItem = (row: Record<string, unknown>): PurchaseListItem => ({
  id: row["id"] as string,
  number: row["number"] as string,
  supplierId: row["supplier_id"] as string,
  supplierName: row["supplier_name"] as string,
  state: purchaseStateOf(row["status"] as string, row["effective_status"] as string),
  orderedOn: (row["ordered_on"] as string | null) ?? null,
  expectedOn: (row["expected_on"] as string | null) ?? null,
  overdue: Boolean(row["overdue"]),
  lineCount: num(row["line_count"]),
  openLines: num(row["open_lines"]),
  totalCents: num(row["total_cents"]),
});

type Line = {
  stockItemId: string | null;
  supplierItemId: string | null;
  description: string;
  unitLabel: string;
  unitFactor: number;
  quantity: number;
  unitPriceCents: number | null;
};

const linesPayload = (lines: Line[]) =>
  lines.map((line) => ({
    stockItemId: line.stockItemId,
    supplierItemId: line.supplierItemId,
    description: line.description,
    unitLabel: line.unitLabel,
    unitFactor: line.unitFactor,
    quantity: line.quantity,
    unitPriceCents: line.unitPriceCents,
  }));

export const listPurchases = createServerFn({ method: "GET" })
  .validator(listPurchasesSchema)
  .handler(async ({ data }): Promise<Result<Page<PurchaseListItem>>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("purchase_overview")
      .select("*", { count: "exact" })
      .range(from, to);

    // The sort the person chose, then the usual order (soonest arrival first) for ties.
    query = applySort(query, data, {
      number: "number",
      ordered: "ordered_on",
      expected: "expected_on",
      total: "total_cents",
    })
      .order("expected_on", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false });

    if (data.status === "open") query = query.in("effective_status", ["ordered", "partial"]);
    else if (data.status === PurchaseState.Draft) query = query.eq("effective_status", "draft");
    else if (data.status === PurchaseState.Received)
      query = query.eq("effective_status", "received");
    else if (data.status === PurchaseState.Cancelled)
      query = query.eq("effective_status", "cancelled");
    if (data.supplierId) query = query.eq("supplier_id", data.supplierId);

    if (data.focus) {
      const ids = await focusIds(caller.supabase, `purchases_${data.focus}`);
      if (!ids) return fail({ message: "focus" }, "Não foi possível carregar as compras.");
      if (ids.length === 0) return { ok: true, total: 0, rows: [] };
      query = query.in("id", ids);
    }

    const search = cleanSearch(data.search);
    if (search) {
      query = query.or(
        `number.ilike.%${search}%,supplier_name.ilike.%${search}%,supplier_ref.ilike.%${search}%`,
      );
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as compras.");
    return {
      ok: true,
      total: count ?? 0,
      rows: ((rows ?? []) as Record<string, unknown>[]).map(toListItem),
    };
  });

export const getPurchase = createServerFn({ method: "GET" })
  .validator(purchaseIdSchema)
  .handler(async ({ data }): Promise<Result<{ purchase: PurchaseDetail }>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("purchase_overview")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a compra.");
    if (!row) return { ok: false, message: "Compra não encontrada." };

    const { data: lineRows } = await caller.supabase
      .from("purchase_lines")
      .select(
        "id, line_no, stock_item_id, supplier_item_id, description, unit_label, unit_factor, quantity, unit_price_cents, quantity_received, quantity_cancelled, stock_items(name, track_quantity)",
      )
      .eq("purchase_id", data.id)
      .order("line_no");
    const lines: PurchaseLine[] = (lineRows ?? []).map((line) => {
      const estoque = (
        Array.isArray(line.stock_items) ? line.stock_items[0] : line.stock_items
      ) as {
        name: string;
        track_quantity: boolean;
      } | null;
      return {
        id: line.id as string,
        lineNo: num(line.line_no),
        stockItemId: (line.stock_item_id as string | null) ?? null,
        stockItemName: estoque?.name ?? null,
        tracked: estoque?.track_quantity ?? false,
        supplierItemId: (line.supplier_item_id as string | null) ?? null,
        description: line.description as string,
        unitLabel: line.unit_label as string,
        unitFactor: num(line.unit_factor),
        quantity: num(line.quantity),
        unitPriceCents: nullable(line.unit_price_cents),
        received: num(line.quantity_received),
        cancelled: num(line.quantity_cancelled),
      };
    });

    const { data: receiptRows } = await caller.supabase
      .from("purchase_receipts")
      .select("id, received_on, note, reversed_at, reverse_reason")
      .eq("purchase_id", data.id)
      .order("received_on", { ascending: false })
      .order("created_at", { ascending: false });
    const receiptIds = (receiptRows ?? []).map((receipt) => receipt.id as string);
    const byReceipt = new Map<string, PurchaseReceipt["lines"]>();
    if (receiptIds.length > 0) {
      const { data: receiptLines } = await caller.supabase
        .from("purchase_receipt_lines")
        .select("receipt_id, line_id, quantity, unit_price_cents")
        .in("receipt_id", receiptIds);
      for (const item of receiptLines ?? []) {
        const list = byReceipt.get(item.receipt_id as string) ?? [];
        list.push({
          lineId: item.line_id as string,
          description: lines.find((line) => line.id === item.line_id)?.description ?? "",
          quantity: num(item.quantity),
          unitPriceCents: nullable(item.unit_price_cents),
        });
        byReceipt.set(item.receipt_id as string, list);
      }
    }
    const receipts: PurchaseReceipt[] = (receiptRows ?? []).map((receipt) => ({
      id: receipt.id as string,
      receivedOn: receipt.received_on as string,
      note: (receipt.note as string | null) ?? null,
      reversed: receipt.reversed_at !== null,
      reverseReason: (receipt.reverse_reason as string | null) ?? null,
      lines: byReceipt.get(receipt.id as string) ?? [],
    }));

    // Invoices are expenses: only people who can see expenses get them.
    const { data: expenseRows } = await caller.supabase
      .from("expenses")
      .select("id, description, status, amount_cents")
      .eq("purchase_id", data.id)
      .order("created_at");
    const invoices: PurchaseInvoice[] = (expenseRows ?? []).map((expense) => ({
      id: expense.id as string,
      description: expense.description as string,
      status: expense.status as PurchaseInvoice["status"],
      amountCents: num(expense.amount_cents),
    }));

    const record = row as Record<string, unknown>;
    return {
      ok: true,
      purchase: {
        ...toListItem(record),
        placedVia: (record["placed_via"] as PlacedVia | null) ?? null,
        supplierRef: (record["supplier_ref"] as string | null) ?? null,
        shippingCents: num(record["shipping_cents"]),
        notes: (record["notes"] as string | null) ?? null,
        cancelReason: (record["cancel_reason"] as string | null) ?? null,
        version: num(record["version"]),
        lines,
        receipts,
        invoices,
      },
    };
  });

export const savePurchase = createServerFn({ method: "POST" })
  .validator(savePurchaseSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("save_purchase", {
      p_id: data.id ?? null,
      p_supplier: data.supplierId,
      p_expected: data.expectedOn,
      p_via: data.placedVia,
      p_ref: data.supplierRef ?? null,
      p_shipping: data.shippingCents,
      p_notes: data.notes ?? null,
      p_lines: linesPayload(data.lines),
      p_version: data.version ?? null,
    });
    if (error) return fail(error, "Não foi possível salvar a compra.");

    if (data.order) {
      const { error: orderError } = await caller.supabase.rpc("order_purchase", {
        p_id: id as string,
        p_expected: data.expectedOn,
      });
      if (orderError) return fail(orderError, "A compra foi salva, mas não foi possível pedi-la.");
    }
    return { ok: true, id: id as string };
  });

export const orderPurchase = createServerFn({ method: "POST" })
  .validator(orderPurchaseSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("order_purchase", {
      p_id: data.id,
      p_expected: data.expectedOn,
    });
    if (error) return fail(error, "Não foi possível pedir a compra.");
    return { ok: true };
  });

export const setPurchaseExpected = createServerFn({ method: "POST" })
  .validator(setExpectedSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_purchase_expected", {
      p_id: data.id,
      p_expected: data.expectedOn,
    });
    if (error) return fail(error, "Não foi possível mudar a data prevista.");
    return { ok: true };
  });

export const cancelPurchase = createServerFn({ method: "POST" })
  .validator(cancelPurchaseSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("cancel_purchase", {
      p_id: data.id,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível cancelar a compra.");
    return { ok: true };
  });

export const deletePurchaseDraft = createServerFn({ method: "POST" })
  .validator(purchaseIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase
      .from("purchases")
      .delete()
      .eq("id", data.id)
      .eq("status", "draft")
      .select("id");
    if (error) return fail(error, "Não foi possível excluir o rascunho.");
    if (!rows?.length) return { ok: false, message: "Só se excluem rascunhos." };
    return { ok: true };
  });

export const receivePurchase = createServerFn({ method: "POST" })
  .validator(receivePurchaseSchema)
  .handler(async ({ data }): Promise<Result<{ receiptId: string }>> => {
    const caller = await requireActionServer("supply.receive");
    if (!caller) return denied;
    const { data: receiptId, error } = await caller.supabase.rpc("receive_purchase", {
      p_purchase: data.id,
      p_lines: data.lines,
      p_received_on: data.receivedOn,
      p_note: data.note ?? null,
      p_idem: data.idempotencyKey,
      p_allow_over: data.allowOver ?? false,
    });
    if (error) return fail(error, "Não foi possível registrar a recepção.");
    return { ok: true, receiptId: receiptId as string };
  });

export const reversePurchaseReceipt = createServerFn({ method: "POST" })
  .validator(reverseReceiptSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.receive");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("reverse_purchase_receipt", {
      p_receipt: data.receiptId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível estornar a recepção.");
    return { ok: true };
  });

/** A purchase made and received at once (bought in the shop), for the history by supplier. */
export const createReceivedPurchase = createServerFn({ method: "POST" })
  .validator(createReceivedSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(["supply.manage"]);
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("create_received_purchase", {
      p_supplier: data.supplierId,
      p_received_on: data.receivedOn,
      p_via: data.placedVia,
      p_ref: data.supplierRef ?? null,
      p_shipping: data.shippingCents,
      p_notes: data.notes ?? null,
      p_lines: linesPayload(data.lines),
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registrar a compra.");
    return { ok: true, id: id as string };
  });

/** Starts the invoice of the purchase as a draft expense and returns it, to be completed there. */
export const purchaseToExpense = createServerFn({ method: "POST" })
  .validator(purchaseIdSchema)
  .handler(async ({ data }): Promise<Result<{ expenseId: string }>> => {
    const caller = await requireActionServer("expenses.create");
    if (!caller) return denied;
    const { data: expenseId, error } = await caller.supabase.rpc("purchase_to_expense", {
      p_purchase: data.id,
    });
    if (error) return fail(error, "Não foi possível preparar a fatura.");
    return { ok: true, expenseId: expenseId as string };
  });

export const listNeeds = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ needs: Need[] }>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("purchase_needs");
    if (error) return fail(error, "Não foi possível calcular o que falta comprar.");
    return {
      ok: true,
      needs: ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        itemId: row["item_id"] as string,
        name: row["name"] as string,
        kind: row["kind"] as Need["kind"],
        unit: row["unit"] as string,
        minQuantity: num(row["min_quantity"]),
        tracked: Boolean(row["tracked"]),
        available: nullable(row["available"]),
        incoming: num(row["incoming"]),
        shortage: num(row["shortage"]),
        flaggedAt: (row["flagged_at"] as string | null) ?? null,
        supplierId: (row["supplier_id"] as string | null) ?? null,
        supplierName: (row["supplier_name"] as string | null) ?? null,
        supplierItemId: (row["supplier_item_id"] as string | null) ?? null,
        supplierItemName: (row["supplier_item_name"] as string | null) ?? null,
        unitLabel: (row["unit_label"] as string) ?? "unidade",
        unitFactor: num(row["unit_factor"]) || 1,
        priceCents: nullable(row["price_cents"]),
        suggested: num(row["suggested"]) || 1,
      })),
    };
  },
);

/** "I need to buy this" on an item nobody counts (or to force a purchase of a counted one). */
export const setBuyFlag = createServerFn({ method: "POST" })
  .validator(buyFlagSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["supply.manage", "stock.adjust"]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_buy_flag", {
      p_item: data.itemId,
      p_flag: data.flag,
    });
    if (error) return fail(error, "Não foi possível marcar o item.");
    return { ok: true };
  });
