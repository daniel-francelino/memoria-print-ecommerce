import { createServerFn } from "@tanstack/react-start";
import { focusIds, FocusKind } from "@/lib/erp/dashboard/focus";
import { CURRENCY } from "@/lib/shared/format";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import {
  notFound,
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";
import {
  closeCostSchema,
  consumeSchema,
  costEntrySchema,
  duplicatesSchema,
  entryAmountSchema,
  expenseIdSchema,
  listExpensesSchema,
  listOrderCostsSchema,
  listSaleMarginsSchema,
  orderCostsSchema,
  payExpenseSchema,
  refreshSaleSchema,
  saveExpenseSchema,
  searchOrdersSchema,
  stockCostSchema,
  voidExpenseSchema,
} from "./schemas";
import type {
  CostComponent,
  Expense,
  ExpenseAllocation,
  ExpenseDetail,
  ExpenseInstallment,
  ExpenseNature,
  ExpensePayment,
  ExpenseStatus,
  MaterialOption,
  OrderCostSummary,
  OrderLineCost,
  SaleMarginRow,
  Settlement,
} from "./types";
import { CostQuality } from "./types";
import { OrderStatus, unpaidOrderStatusesFilter } from "@/lib/erp/orders/types";
import { ALL } from "@/lib/shared/enums";
import { Action } from "@/lib/shared/auth/actions";

const num = (value: unknown) => Number(value ?? 0);
const numOrNull = (value: unknown) =>
  value === null || value === undefined ? null : Number(value);

const toExpense = (row: Record<string, unknown>): Expense => ({
  id: row["id"] as string,
  description: row["description"] as string,
  nature: row["nature"] as ExpenseNature,
  categoryId: row["category_id"] as string | null,
  categoryName: (row["category_name"] as string | null) ?? null,
  amountCents: num(row["amount_cents"]),
  occurredOn: row["occurred_on"] as string,
  dueOn: row["due_on"] as string | null,
  supplier: row["supplier"] as string | null,
  supplierId: (row["supplier_id"] as string | null) ?? null,
  reference: row["reference"] as string | null,
  status: row["status"] as ExpenseStatus,
  voidReason: row["void_reason"] as string | null,
  paidCents: num(row["paid_cents"]),
  settlement: row["settlement"] as Settlement,
});

export const listExpenseCategories = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ categories: { id: string; name: string }[] }>> => {
    const caller = await requireActionServer(Action.Expenses.View);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("expense_categories")
      .select("id, name")
      .eq("active", true)
      .order("name");
    if (error) return fail(error, "Não foi possível carregar as categorias.");
    return {
      ok: true,
      categories: data.map((row) => ({ id: row.id, name: row.name })),
    };
  },
);

export const listExpenses = createServerFn({ method: "GET" })
  .validator(listExpensesSchema)
  .handler(async ({ data }): Promise<Result<Page<Expense>>> => {
    const caller = await requireActionServer(Action.Expenses.View);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("expense_overview")
      .select("*", { count: "exact" })
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.status !== ALL) query = query.eq("status", data.status);
    if (data.nature) query = query.eq("nature", data.nature);
    if (data.categoryId) query = query.eq("category_id", data.categoryId);
    if (data.settlement) query = query.eq("settlement", data.settlement);
    if (data.from) query = query.gte("occurred_on", data.from);
    if (data.to) query = query.lte("occurred_on", data.to);
    if (data.focus) {
      const ids = await focusIds(caller.supabase, FocusKind.ExpensesStale);
      if (!ids) return fail({ message: "focus" }, "Não foi possível carregar as despesas.");
      if (ids.length === 0)
        return { ok: true, page: data.page, pageSize: data.pageSize, total: 0, rows: [] };
      query = query.in("id", ids);
    }

    const search = cleanSearch(data.search);
    if (search) {
      query = query.or(
        `description.ilike.%${search}%,supplier.ilike.%${search}%,reference.ilike.%${search}%`,
      );
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as despesas.");
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: count ?? 0,
      rows: (rows ?? []).map(toExpense),
    };
  });

export const getExpense = createServerFn({ method: "GET" })
  .validator(expenseIdSchema)
  .handler(async ({ data }): Promise<Result<{ expense: ExpenseDetail }>> => {
    const caller = await requireActionServer(Action.Expenses.View);
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("expense_overview")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a despesa.");
    if (!row) return notFound("Despesa não encontrada.");

    const [allocations, installments, payments] = await Promise.all([
      caller.supabase
        .from("expense_allocations")
        .select("*, orders(number)")
        .eq("expense_id", data.id)
        .order("amount_cents", { ascending: false }),
      caller.supabase
        .from("expense_installment_status")
        .select("id, number, amount_cents, due_on, payment_id, paid_on")
        .eq("expense_id", data.id)
        .order("number"),
      caller.supabase
        .from("expense_payments")
        .select("id, kind, amount_cents, method, paid_on, reason")
        .eq("expense_id", data.id)
        .order("paid_on", { ascending: false }),
    ]);
    const failure = allocations.error ?? installments.error ?? payments.error;
    if (failure) return fail(failure, "Não foi possível carregar a despesa.");

    return {
      ok: true,
      expense: {
        ...toExpense(row),
        allocations: (allocations.data ?? []).map((item): ExpenseAllocation => {
          const order = item["orders"] as { number: string } | { number: string }[] | null;
          return {
            id: item["id"],
            amountCents: num(item["amount_cents"]),
            nature: item["nature"] as ExpenseNature,
            component: item["component"] as CostComponent | null,
            orderId: item["order_id"],
            orderNumber: (Array.isArray(order) ? order[0]?.number : order?.number) ?? null,
            orderItemId: item["order_item_id"],
            saleId: item["sale_id"],
            fairId: item["fair_id"],
            targetLabel: item["target_label"],
          };
        }),
        installments: (installments.data ?? []).map((item): ExpenseInstallment => ({
          id: item.id as string,
          number: num(item.number),
          amountCents: num(item.amount_cents),
          dueOn: item.due_on as string,
          paymentId: item.payment_id,
          paidOn: item.paid_on,
        })),
        payments: (payments.data ?? []).map((item): ExpensePayment => ({
          id: item.id,
          kind: item.kind as ExpensePayment["kind"],
          amountCents: num(item.amount_cents),
          method: item.method as ExpensePayment["method"],
          paidOn: item.paid_on,
          reason: item.reason,
        })),
      },
    };
  });

export const findExpenseDuplicates = createServerFn({ method: "GET" })
  .validator(duplicatesSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{
        matches: { id: string; description: string; amountCents: number; occurredOn: string }[];
      }>
    > => {
      const caller = await requireActionServer(Action.Expenses.View);
      if (!caller) return denied;
      const { data: rows, error } = await caller.supabase.rpc("find_expense_duplicates", {
        p_supplier: data.supplier,
        p_reference: data.reference,
        p_exclude: data.excludeId ?? null,
      });
      if (error) return fail(error);
      return {
        ok: true,
        matches: (rows ?? []).map((row) => ({
          id: row["id"],
          description: row["description"],
          amountCents: num(row["amount_cents"]),
          occurredOn: row["occurred_on"],
        })),
      };
    },
  );

export const searchOrdersForCosts = createServerFn({ method: "GET" })
  .validator(searchOrdersSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ orders: { id: string; number: string; customerName: string | null }[] }>
    > => {
      const caller = await requireActionServer([
        Action.Expenses.Create,
        Action.Expenses.Update,
        Action.Costs.Manage,
      ]);
      if (!caller) return denied;

      let query = caller.supabase
        .from("orders")
        .select("id, number, customers(name)")
        .not("status", "in", unpaidOrderStatusesFilter(OrderStatus.Draft))
        .order("created_at", { ascending: false })
        .limit(20);
      const search = cleanSearch(data.search);
      if (search) query = query.ilike("number", `%${search}%`);

      const { data: rows, error } = await query;
      if (error) return fail(error);
      return {
        ok: true,
        orders: (rows ?? []).map((row) => {
          const customer = row["customers"] as { name: string } | { name: string }[] | null;
          return {
            id: row["id"],
            number: (row["number"] as string | null) ?? "",
            customerName: (Array.isArray(customer) ? customer[0]?.name : customer?.name) ?? null,
          };
        }),
      };
    },
  );

export const saveExpense = createServerFn({ method: "POST" })
  .validator(saveExpenseSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(
      data.id ? Action.Expenses.Update : Action.Expenses.Create,
    );
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("save_expense", {
      p_id: data.id ?? null,
      p_description: data.description,
      p_nature: data.nature,
      p_category: data.categoryId,
      p_amount: data.amountCents,
      p_occurred: data.occurredOn,
      p_due: data.dueOn,
      p_supplier: data.supplier ?? null,
      p_supplier_id: data.supplierId,
      p_reference: data.reference ?? null,
      p_allocations: data.allocations.map((item) => ({
        amountCents: item.amountCents,
        nature: item.nature,
        component: item.component ?? null,
        orderId: item.orderId ?? null,
        orderItemId: item.orderItemId ?? null,
        saleId: item.saleId ?? null,
        fairId: item.fairId ?? null,
        targetLabel: item.targetLabel ?? null,
      })),
      p_installments: data.installments.map((item) => ({
        id: item.id ?? null,
        amountCents: item.amountCents,
        dueOn: item.dueOn,
      })),
      p_confirm: data.confirm,
    });
    if (error) return fail(error, "Não foi possível salvar a despesa.");
    return { ok: true, id };
  });

export const confirmExpense = createServerFn({ method: "POST" })
  .validator(expenseIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Expenses.Update);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("confirm_expense", { p_id: data.id });
    if (error) return fail(error, "Não foi possível confirmar a despesa.");
    return { ok: true };
  });

export const voidExpense = createServerFn({ method: "POST" })
  .validator(voidExpenseSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Expenses.Delete);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("void_expense", {
      p_id: data.id,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível anular a despesa.");
    return { ok: true };
  });

export const deleteExpenseDraft = createServerFn({ method: "POST" })
  .validator(expenseIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Expenses.Delete);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("delete_expense_draft", { p_id: data.id });
    if (error) return fail(error, "Não foi possível excluir o rascunho.");
    return { ok: true };
  });

export const payExpense = createServerFn({ method: "POST" })
  .validator(payExpenseSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Expenses.Pay);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("pay_expense", {
      p_id: data.id,
      p_kind: data.kind,
      p_amount: data.amountCents,
      p_method: data.method,
      p_date: data.date ?? null,
      p_reason: data.reason ?? null,
      p_idem: data.idempotencyKey,
      p_installment: data.installmentId ?? null,
    });
    if (error) return fail(error, "Não foi possível registrar o pagamento.");
    return { ok: true };
  });

export const listOrderCosts = createServerFn({ method: "GET" })
  .validator(listOrderCostsSchema)
  .handler(async ({ data }): Promise<Result<Page<OrderCostSummary>>> => {
    const caller = await requireActionServer(Action.Costs.View);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("order_cost_summary")
      .select("*", { count: "exact" })
      .order("number", { ascending: false })
      .range(from, to);
    const search = cleanSearch(data.search);
    if (search) query = query.or(`number.ilike.%${search}%,customer_name.ilike.%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar os custos.");
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: count ?? 0,
      rows: (rows ?? []).map((row) => ({
        orderId: row["order_id"] as string,
        number: row["number"] as string,
        status: row["status"] as string,
        customerName: row["customer_name"],
        estimatedCents: numOrNull(row["estimated_cents"]),
        estimateIncomplete: Boolean(row["estimate_incomplete"]),
        actualCents: num(row["actual_cents"]),
        effectiveCents: numOrNull(row["effective_cents"]),
        lines: num(row["lines"]),
        closedLines: num(row["closed_lines"]),
        quality: row["quality"] as CostQuality,
      })),
    };
  });

export const getOrderCosts = createServerFn({ method: "GET" })
  .validator(orderCostsSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ order: { id: string; number: string; status: string }; lines: OrderLineCost[] }>
    > => {
      const caller = await requireActionServer(Action.Costs.View);
      if (!caller) return denied;

      const { data: order, error } = await caller.supabase
        .from("orders")
        .select("id, number, status")
        .eq("id", data.orderId)
        .maybeSingle();
      if (error) return fail(error, "Não foi possível carregar a encomenda.");
      if (!order) return notFound("Encomenda não encontrada.");

      const [items, costs, entries] = await Promise.all([
        caller.supabase
          .from("order_items")
          .select("id, line_no, variant_id, product_name, description, quantity")
          .eq("order_id", data.orderId)
          .order("line_no"),
        caller.supabase.from("order_item_costs").select("*").eq("order_id", data.orderId),
        caller.supabase
          .from("production_cost_entries")
          .select("id, order_item_id, component, amount_cents, quantity, note, movement_id")
          .order("created_at"),
      ]);
      const failure = items.error ?? costs.error ?? entries.error;
      if (failure) return fail(failure, "Não foi possível carregar os custos.");

      const costByItem = new Map(
        (costs.data ?? []).map((row) => [row["order_item_id"] as string, row]),
      );

      return {
        ok: true,
        order: {
          id: order.id,
          number: order.number ?? "",
          status: order.status,
        },
        lines: (items.data ?? []).map((item): OrderLineCost => {
          const cost = costByItem.get(item.id);
          return {
            itemId: item.id,
            variantId: item.variant_id,
            lineNo: item.line_no,
            description: `${item.product_name} · ${item.description}`,
            quantity: item.quantity,
            estimatedCents: numOrNull(cost?.["estimated_cents"]),
            actualCents: num(cost?.["actual_cents"]),
            effectiveCents: numOrNull(cost?.["effective_cents"]),
            pendingEntries: num(cost?.["pending_entries"]),
            closed: Boolean(cost?.["closed"]),
            quality: (cost?.["quality"] as CostQuality) ?? CostQuality.Missing,
            entries: (entries.data ?? [])
              .filter((entry) => entry["order_item_id"] === item.id)
              .map((entry) => ({
                id: entry["id"],
                component: entry["component"] as CostComponent,
                amountCents: numOrNull(entry["amount_cents"]),
                quantity: numOrNull(entry["quantity"]),
                note: entry["note"],
                fromStock: entry["movement_id"] !== null,
              })),
          };
        }),
      };
    },
  );

export const listSaleMargins = createServerFn({ method: "GET" })
  .validator(listSaleMarginsSchema)
  .handler(async ({ data }): Promise<Result<Page<SaleMarginRow>>> => {
    const caller = await requireActionServer(Action.Costs.View);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    const {
      data: rows,
      count,
      error,
    } = await caller.supabase
      .from("sale_margin")
      .select("*", { count: "exact" })
      .ilike("number", `%${data.search ?? ""}%`)
      .order("sale_date", { ascending: false })
      .range(from, to);
    if (error) return fail(error, "Não foi possível carregar as margens.");
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: count ?? 0,
      rows: (rows ?? []).map((row) => ({
        saleId: row["sale_id"] as string,
        number: row["number"] as string,
        saleDate: row["sale_date"] as string,
        channel: row["channel"] as string,
        netCents: num(row["net_cents"]),
        currency: (row["currency"] as string | null) ?? CURRENCY,
        costCents: numOrNull(row["cost_cents"]),
        marginCents: numOrNull(row["margin_cents"]),
        provisional: Boolean(row["provisional"]),
      })),
    };
  });

export const listMaterials = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ materials: MaterialOption[] }>> => {
    const caller = await requireActionServer([Action.Stock.Adjust, Action.Costs.Manage]);
    if (!caller) return denied;

    const [items, costs] = await Promise.all([
      caller.supabase
        .from("stock_items")
        .select("id, name, unit")
        .in("kind", ["material", "packaging"])
        .eq("status", "active")
        .order("name"),
      caller.supabase.from("stock_item_costs").select("item_id, cost_cents"),
    ]);
    if (items.error) return fail(items.error, "Não foi possível carregar os materiais.");
    const costById = new Map((costs.data ?? []).map((row) => [row.item_id, num(row.cost_cents)]));
    return {
      ok: true,
      materials: (items.data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        unit: row.unit,
        costCents: costById.get(row.id) ?? null,
      })),
    };
  },
);

export const addCostEntry = createServerFn({ method: "POST" })
  .validator(costEntrySchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Costs.Manage);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("add_cost_entry", {
      p_order_item: data.orderItemId,
      p_component: data.component,
      p_amount: data.amountCents,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível registrar o custo.");
    return { ok: true };
  });

export const setCostEntryAmount = createServerFn({ method: "POST" })
  .validator(entryAmountSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Costs.Manage);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_cost_entry_amount", {
      p_entry: data.entryId,
      p_amount: data.amountCents,
    });
    if (error) return fail(error, "Não foi possível apurar o custo.");
    return { ok: true };
  });

export const closeItemCost = createServerFn({ method: "POST" })
  .validator(closeCostSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Costs.Manage);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("close_item_cost", {
      p_order_item: data.orderItemId,
    });
    if (error) return fail(error, "Não foi possível fechar o custo da linha.");
    return { ok: true };
  });

export const consumeMaterial = createServerFn({ method: "POST" })
  .validator(consumeSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Stock.Adjust);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("consume_material_for_order", {
      p_order_item: data.orderItemId,
      p_stock_item: data.stockItemId,
      p_quantity: data.quantity,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registrar o consumo.");
    return { ok: true };
  });

export const setStockItemCost = createServerFn({ method: "POST" })
  .validator(stockCostSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Costs.Manage);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_stock_item_cost", {
      p_item: data.itemId,
      p_cost: data.costCents,
    });
    if (error) return fail(error, "Não foi possível salvar o custo de referência.");
    return { ok: true };
  });

export const refreshSaleCosts = createServerFn({ method: "POST" })
  .validator(refreshSaleSchema)
  .handler(async ({ data }): Promise<Result<{ changed: number }>> => {
    const caller = await requireActionServer(Action.Costs.Manage);
    if (!caller) return denied;
    const { data: changed, error } = await caller.supabase.rpc("refresh_sale_costs", {
      p_sale: data.saleId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível revisar o custo da venda.");
    return { ok: true, changed: Number(changed ?? 0) };
  });
