import type { Offer, Supply } from "@/lib/erp/catalog/types";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { focusIds } from "@/lib/erp/dashboard/focus";
import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { purgeOrderFiles } from "@/lib/erp/orders/attachments-purge";
import {
  applySort,
  notFound,
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
  parseOutput,
} from "@/lib/shared/server-utils";
import {
  addTaskSchema,
  addOrderItemSchema,
  advanceItemSchema,
  refreshOrderItemSchema,
  blockOrderSchema,
  cancelOrderSchema,
  confirmOrderSchema,
  createOrderSchema,
  fulfillSchema,
  listOrdersSchema,
  orderIdSchema,
  prepareItemSchema,
  receiptSchema,
  searchVariantsSchema,
  taskStatusSchema,
  updateOrderSchema,
} from "./schemas";
import type {
  Assignee,
  Channel,
  DeliveryMethod,
  Fulfillment,
  LogEntry,
  OrderDetail,
  OrderLine,
  OrderListItem,
  OrderStatus,
  OrderTask,
  PaymentTerms,
  Priority,
  Stage,
  TaskStatus,
  VariantChoice,
} from "./types";
import { unpaidOrderStatusesFilter } from "./types";
import { ALL } from "@/lib/shared/enums";
import { SaleSort } from "@/lib/erp/sales/catalog";
import { toSaleCatalogVariant } from "@/lib/erp/sales/mappers";
import {
  saleCatalogFacetsResultSchema,
  saleCatalogFacetsSchema,
  searchSaleVariantsSchema,
} from "@/lib/erp/sales/schemas";
import type { SaleCatalogFacets, SaleCatalogVariant } from "@/lib/erp/sales/types";
import { Action } from "@/lib/shared/auth/actions";

const num = (value: unknown) => Number(value ?? 0);

const loadAssignees = async (caller: Caller) => {
  const { data } = await caller.supabase.rpc("order_assignees");
  return ((data ?? []) as { id: string; name: string }[]).map((row) => ({
    id: row.id,
    name: row.name,
  }));
};

type OrderLineInput = {
  variantId: string;
  quantity: number;
  unitPriceCents?: number | undefined;
  discountCents?: number | undefined;
  briefing?: string | undefined;
  personalization?: string | undefined;
};

const itemPayload = (item: OrderLineInput) => ({
  variantId: item.variantId,
  quantity: item.quantity,
  unitPriceCents: item.unitPriceCents ?? null,
  discountCents: item.discountCents ?? 0,
  briefing: item.briefing ?? null,
  personalization: item.personalization ?? null,
});

const itemsPayload = (items: OrderLineInput[]) => items.map(itemPayload);

const toLine = (row: Record<string, unknown>): OrderLine => ({
  id: row["id"] as string,
  lineNo: row["line_no"] as number,
  variantId: row["variant_id"] as string,
  sku: row["sku"] as string,
  productName: row["product_name"] as string,
  description: row["description"] as string,
  offer: row["offer"] as Offer,
  supply: row["supply"] as Supply,
  leadTimeDays: row["lead_time_days"] as number | null,
  unitPriceCents: row["unit_price_cents"] as number,
  discountCents: row["discount_cents"] as number,
  quantity: row["quantity"] as number,
  prepared: row["quantity_prepared"] as number,
  shipped: row["quantity_shipped"] as number,
  delivered: row["quantity_delivered"] as number,
  cancelled: row["quantity_cancelled"] as number,
  briefing: row["briefing"] as string | null,
  personalization: row["personalization"] as string | null,
  stage: row["stage"] as Stage,
  approvedAt: row["approved_at"] as string | null,
  artApproval: row["art_approval"] === true,
});

export const listOrders = createServerFn({ method: "GET" })
  .validator(listOrdersSchema)
  .handler(async ({ data }): Promise<Result<Page<OrderListItem>>> => {
    const caller = await requireActionServer(Action.Orders.View);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("orders")
      .select(
        "id, number, status, due_date, priority, channel, responsible_id, blocked_reason, currency, customers(name), order_items(quantity, quantity_cancelled, quantity_prepared, quantity_delivered, unit_price_cents, discount_cents)",
        { count: "exact" },
      )
      .range(from, to);

    if (data.status === "open") {
      query = query.in("status", ["confirmed", "in_progress", "ready", "delivering"]);
    } else if (data.status !== ALL) {
      query = query.eq("status", data.status);
    } else {
      query = query.not("status", "in", unpaidOrderStatusesFilter());
    }
    if (data.responsibleId) query = query.eq("responsible_id", data.responsibleId);
    if (data.channel) query = query.eq("channel", data.channel);
    if (data.priority) query = query.eq("priority", data.priority);
    if (data.dueFrom) query = query.gte("due_date", data.dueFrom);
    if (data.dueTo) query = query.lte("due_date", data.dueTo);
    if (data.blockedOnly) query = query.not("blocked_reason", "is", null);
    if (data.focus) {
      const ids = await focusIds(caller.supabase, `orders_${data.focus}`);
      if (!ids) return fail({ message: "focus" }, "Não foi possível carregar as encomendas.");
      if (ids.length === 0)
        return { ok: true, page: data.page, pageSize: data.pageSize, total: 0, rows: [] };
      query = query.in("id", ids);
    }

    const search = cleanSearch(data.search);
    if (search) {
      const { data: customers } = await caller.supabase
        .from("customers")
        .select("id")
        .ilike("name", `%${search}%`)
        .limit(50);
      const ids = (customers ?? []).map((row) => row.id);
      query = query.or(
        ids.length > 0
          ? `number.ilike.%${search}%,customer_id.in.(${ids.join(",")})`
          : `number.ilike.%${search}%`,
      );
    }

    query = applySort(query, data, { number: "number", due: "due_date" })
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false });

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as encomendas.");

    const assignees = new Map(
      (await loadAssignees(caller)).map((person) => [person.id, person.name]),
    );

    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: count ?? 0,
      rows: rows.map((row) => {
        const lines = (row.order_items ?? []) as Record<string, number>[];
        const customer = (Array.isArray(row.customers) ? row.customers[0] : row.customers) as {
          name: string;
        } | null;
        return {
          id: row.id,
          number: row.number ?? "",
          status: row.status as OrderStatus,
          customerName: customer?.name ?? null,
          dueDate: row.due_date,
          priority: row.priority as Priority,
          channel: row.channel as Channel,
          responsibleName: assignees.get(row.responsible_id as string) ?? null,
          blockedReason: row.blocked_reason,
          currency: row.currency,
          totalCents: lines.reduce(
            (sum, line) =>
              sum +
              Math.round(
                (num(line["quantity"]) - num(line["quantity_cancelled"])) *
                  ((num(line["quantity"]) * num(line["unit_price_cents"]) -
                    num(line["discount_cents"])) /
                    Math.max(num(line["quantity"]), 1)),
              ),
            0,
          ),
          quantity: lines.reduce(
            (sum, line) => sum + num(line["quantity"]) - num(line["quantity_cancelled"]),
            0,
          ),
          prepared: lines.reduce((sum, line) => sum + num(line["quantity_prepared"]), 0),
          delivered: lines.reduce((sum, line) => sum + num(line["quantity_delivered"]), 0),
        };
      }),
    };
  });

export const getOrder = createServerFn({ method: "GET" })
  .validator(orderIdSchema)
  .handler(async ({ data }): Promise<Result<{ order: OrderDetail }>> => {
    const caller = await requireActionServer(Action.Orders.View);
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("orders")
      .select("*, customers(id, name)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a encomenda.");
    if (!row) return notFound("Encomenda não encontrada.");

    const [lines, tasks, fulfillments, log, totals, assignees] = await Promise.all([
      caller.supabase.from("order_items").select("*").eq("order_id", data.id).order("line_no"),
      caller.supabase.from("order_tasks").select("*").eq("order_id", data.id).order("created_at"),
      caller.supabase
        .from("order_fulfillments")
        .select(
          "id, method, tracking, shipped_at, received_at, order_fulfillment_items(quantity, order_item_id)",
        )
        .eq("order_id", data.id)
        .order("shipped_at", { ascending: false }),
      caller.supabase
        .from("order_status_log")
        .select("id, action, from_status, to_status, reason, created_at")
        .eq("order_id", data.id)
        .order("created_at", { ascending: false })
        .limit(100),
      caller.supabase
        .from("order_totals")
        .select("agreed_cents, current_cents")
        .eq("order_id", data.id)
        .maybeSingle(),
      loadAssignees(caller),
    ]);

    const orderLines = (lines.data ?? []).map(toLine);
    const lineById = new Map(orderLines.map((line) => [line.id, line]));
    const names = new Map(assignees.map((person) => [person.id, person.name]));
    const customer = (Array.isArray(row.customers) ? row.customers[0] : row.customers) as {
      id: string;
      name: string;
    } | null;

    return {
      ok: true,
      order: {
        id: row.id,
        number: row.number ?? "",
        publicCode: row.public_code,
        status: row.status as OrderStatus,
        version: row.version,
        customer,
        channel: row.channel as Channel,
        responsibleId: row.responsible_id,
        responsibleName: names.get(row.responsible_id as string) ?? null,
        priority: row.priority as Priority,
        dueDate: row.due_date,
        depositCents: row.deposit_cents,
        paymentTerms: row.payment_terms as PaymentTerms | null,
        deliveryMethod: row.delivery_method as DeliveryMethod,
        deliveryAddress: row.delivery_address as OrderDetail["deliveryAddress"],
        notes: row.notes,
        blockedReason: row.blocked_reason,
        cancelReason: row.cancel_reason,
        confirmedAt: row.confirmed_at,
        completedAt: row.completed_at,
        createdAt: row.created_at,
        lines: orderLines,
        tasks: (tasks.data ?? []).map((task): OrderTask => ({
          id: task.id,
          lineId: task.order_item_id,
          title: task.title,
          assigneeName: names.get(task.assignee_id as string) ?? null,
          dueDate: task.due_date,
          status: task.status as TaskStatus,
        })),
        fulfillments: (fulfillments.data ?? []).map((fulfillment): Fulfillment => ({
          id: fulfillment.id,
          method: fulfillment.method as DeliveryMethod,
          tracking: fulfillment.tracking,
          shippedAt: fulfillment.shipped_at,
          receivedAt: fulfillment.received_at,
          items: (
            (fulfillment.order_fulfillment_items ?? []) as {
              quantity: number;
              order_item_id: string;
            }[]
          ).map((item) => ({
            lineNo: lineById.get(item.order_item_id)?.lineNo ?? 0,
            description: lineById.get(item.order_item_id)?.description ?? "",
            quantity: item.quantity,
          })),
        })),
        log: (log.data ?? []).map((entry): LogEntry => ({
          id: entry.id,
          action: entry.action,
          fromStatus: entry.from_status,
          toStatus: entry.to_status,
          reason: entry.reason,
          createdAt: entry.created_at,
        })),
        agreedCents: Number(totals.data?.agreed_cents ?? 0),
        currentCents: Number(totals.data?.current_cents ?? 0),
        currency: row.currency,
      },
    };
  });

export const listAssignees = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ assignees: Assignee[] }>> => {
    const caller = await requireActionServer(Action.Orders.View);
    if (!caller) return denied;
    return { ok: true, assignees: await loadAssignees(caller) };
  },
);

export const searchOrderVariants = createServerFn({ method: "GET" })
  .validator(searchVariantsSchema)
  .handler(async ({ data }): Promise<Result<{ variants: VariantChoice[] }>> => {
    const caller = await requireActionServer([Action.Orders.Create, Action.Orders.Update]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase.rpc("search_order_variants", {
      p_search: data.search ?? "",
    });
    if (error) return fail(error);

    return {
      ok: true,
      variants: (rows ?? []).map((row) => ({
        id: row["id"],
        sku: row["sku"],
        productName: row["product_name"],
        label: row["label"],
        priceCents: row["price_cents"],
        supply: row["supply"] as Supply,
        offer: row["offer"] as Offer,
        available: row["available"] === null ? null : Number(row["available"]),
      })),
    };
  });

export const searchOrderCatalog = createServerFn({ method: "GET" })
  .validator(searchSaleVariantsSchema)
  .handler(async ({ data }): Promise<Result<Page<SaleCatalogVariant>>> => {
    const caller = await requireActionServer([Action.Orders.Create, Action.Orders.Update]);
    if (!caller) return denied;

    const [offset] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("search_order_catalog", {
      p_search: data.search ?? "",
      p_category: data.categoryId ?? null,
      p_collection: data.collectionId ?? null,
      p_in_stock: data.inStock ?? false,
      p_options: data.options ?? {},
      p_sort: data.sort ?? SaleSort.Name,
      p_offset: offset,
      p_limit: data.pageSize,
    });
    if (error) return fail(error, "Não foi possível pesquisar os artigos.");
    const list = rows ?? [];
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: Number(list[0]?.["total"] ?? 0),
      rows: list.map(toSaleCatalogVariant),
    };
  });

export const getOrderCatalogFacets = createServerFn({ method: "GET" })
  .validator(saleCatalogFacetsSchema)
  .handler(async ({ data }): Promise<Result<{ facets: SaleCatalogFacets }>> => {
    const caller = await requireActionServer([Action.Orders.Create, Action.Orders.Update]);
    if (!caller) return denied;

    const { data: facets, error } = await caller.supabase.rpc("order_catalog_facets", {
      p_search: data.search ?? "",
      p_category: data.categoryId ?? null,
      p_collection: data.collectionId ?? null,
      p_in_stock: data.inStock ?? false,
    });
    if (error) return fail(error, "Não foi possível carregar os filtros.");
    const parsed = parseOutput(
      saleCatalogFacetsResultSchema,
      facets,
      "Não foi possível carregar os filtros.",
    );
    if (!parsed.ok) return parsed;
    return { ok: true, facets: parsed.value };
  });

export const createOrder = createServerFn({ method: "POST" })
  .validator(createOrderSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(Action.Orders.Create);
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("create_order", {
      p_customer: data.customerId,
      p_channel: data.channel,
      p_due: data.dueDate,
      p_responsible: data.responsibleId,
      p_priority: data.priority,
      p_notes: data.notes ?? null,
      p_delivery: data.deliveryMethod,
      p_deposit: data.depositCents,
      p_terms: data.paymentTerms,
      p_items: itemsPayload(data.items),
    });
    if (error) return fail(error, "Não foi possível criar a encomenda.");
    return { ok: true, id };
  });

export const updateOrder = createServerFn({ method: "POST" })
  .validator(updateOrderSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer(Action.Orders.Update);
    if (!caller) return denied;

    const { data: version, error } = await caller.supabase.rpc("update_order", {
      p_order: data.id,
      p_version: data.version,
      p_customer: data.customerId,
      p_channel: data.channel,
      p_due: data.dueDate,
      p_responsible: data.responsibleId,
      p_priority: data.priority,
      p_notes: data.notes ?? null,
      p_delivery: data.deliveryMethod,
      p_deposit: data.depositCents,
      p_terms: data.paymentTerms,
      p_items: data.items ? itemsPayload(data.items) : null,
      p_reason: data.reason ?? null,
    });
    if (error) return fail(error, "Não foi possível salvar a encomenda.");
    return { ok: true, version };
  });

export const confirmOrder = createServerFn({ method: "POST" })
  .validator(confirmOrderSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ChangeStatus);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("confirm_order", {
      p_order: data.id,
      p_version: data.version ?? null,
    });
    if (error) return fail(error, "Não foi possível confirmar a encomenda.");
    return { ok: true };
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .validator(cancelOrderSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Cancel);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("cancel_order", {
      p_order: data.id,
      p_reason: data.reason,
      p_version: data.version ?? null,
    });
    if (error) return fail(error, "Não foi possível cancelar a encomenda.");
    await purgeOrderFiles(caller, data.id);
    return { ok: true };
  });

export const addOrderItem = createServerFn({ method: "POST" })
  .validator(addOrderItemSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer(Action.Orders.Update);
    if (!caller) return denied;

    const { data: version, error } = await caller.supabase.rpc("add_order_item", {
      p_order: data.orderId,
      p_version: data.version,
      p_item: itemPayload(data),
      p_reason: data.reason ?? null,
    });
    if (error) return fail(error, "Não foi possível adicionar o artigo.");
    return { ok: true, version };
  });

const refreshedLineSchema = z.object({
  version: z.number(),
  priceBefore: z.number(),
  priceAfter: z.number(),
});

export const refreshOrderItem = createServerFn({ method: "POST" })
  .validator(refreshOrderItemSchema)
  .handler(async ({ data }): Promise<Result<{ priceBefore: number; priceAfter: number }>> => {
    const caller = await requireActionServer(Action.Prices.Update);
    if (!caller) return denied;

    const { data: refreshed, error } = await caller.supabase.rpc("refresh_order_item", {
      p_item: data.itemId,
      p_version: data.version,
      p_reason: data.reason ?? null,
    });
    if (error) return fail(error, "Não foi possível atualizar a linha.");
    const parsed = parseOutput(
      refreshedLineSchema,
      refreshed,
      "Não foi possível atualizar a linha.",
    );
    if (!parsed.ok) return parsed;
    return { ok: true, ...parsed.value };
  });

export const advanceOrderItem = createServerFn({ method: "POST" })
  .validator(advanceItemSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ChangeStatus);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("advance_order_item", {
      p_item: data.itemId,
      p_action: data.action,
      p_note: data.note ?? null,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const prepareOrderItem = createServerFn({ method: "POST" })
  .validator(prepareItemSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ChangeStatus);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("prepare_order_item", {
      p_item: data.itemId,
      p_quantity: data.quantity,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const setOrderBlocked = createServerFn({ method: "POST" })
  .validator(blockOrderSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ChangeStatus);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_order_blocked", {
      p_order: data.id,
      p_reason: data.reason,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const fulfillOrder = createServerFn({ method: "POST" })
  .validator(fulfillSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(Action.Orders.ChangeStatus);
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("fulfill_order", {
      p_order: data.orderId,
      p_method: data.method,
      p_tracking: data.tracking ?? null,
      p_items: data.items,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registrar a entrega.");
    return { ok: true, id };
  });

export const confirmReceipt = createServerFn({ method: "POST" })
  .validator(receiptSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ChangeStatus);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("confirm_fulfillment_receipt", {
      p_fulfillment: data.fulfillmentId,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const addOrderTask = createServerFn({ method: "POST" })
  .validator(addTaskSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Update);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("add_order_task", {
      p_order: data.orderId,
      p_item: data.itemId,
      p_title: data.title,
      p_assignee: data.assigneeId,
      p_due: data.dueDate,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const setOrderTaskStatus = createServerFn({ method: "POST" })
  .validator(taskStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.Update);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_order_task_status", {
      p_task: data.taskId,
      p_status: data.status,
    });
    if (error) return fail(error);
    return { ok: true };
  });
