import { createServerFn } from "@tanstack/react-start";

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
  createSaleSchema,
  customerSalesSchema,
  listSalesSchema,
  returnSchema,
  saleCatalogFacetsSchema,
  saleIdSchema,
  searchSaleVariantsSchema,
  voidSaleSchema,
} from "./schemas";
import { SaleSort } from "./catalog";
import { toSaleCatalogVariant } from "./mappers";
import type {
  ChannelOption,
  SaleCatalogFacets,
  SaleCatalogVariant,
  SaleDetail,
  SaleItem,
  SaleListItem,
} from "./types";
import { ALL } from "@/lib/shared/enums";
import { SaleStatus } from "./types";

const num = (value: unknown) => Number(value ?? 0);
const one = <T>(value: T | T[] | null): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : value;

const LIST_SELECT =
  "id, number, sale_date, status, channel, channel_ref, total_cents, customers(name), orders(number), sale_returns(credit_cents)";

const toListItem = (row: Record<string, unknown>): SaleListItem => ({
  id: row["id"] as string,
  number: row["number"] as string,
  saleDate: row["sale_date"] as string,
  status: row["status"] as SaleStatus,
  customerName: one(row["customers"] as { name: string } | { name: string }[] | null)?.name ?? null,
  channel: row["channel"] as string,
  channelRef: row["channel_ref"] as string | null,
  orderNumber:
    one(row["orders"] as { number: string } | { number: string }[] | null)?.number ?? null,
  totalCents: num(row["total_cents"]),
  returnedCents: ((row["sale_returns"] ?? []) as { credit_cents: number }[]).reduce(
    (sum, item) => sum + num(item.credit_cents),
    0,
  ),
});

export const listChannels = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ channels: ChannelOption[] }>> => {
    const caller = await requireActionServer(["sales.view", "sales.create"]);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("sales_channels")
      .select("key, name")
      .eq("active", true)
      .order("sort_order");
    if (error) return fail(error, "Não foi possível carregar os canais.");
    return {
      ok: true,
      channels: data.map((row) => ({ key: row.key as string, name: row.name as string })),
    };
  },
);

export const listSales = createServerFn({ method: "GET" })
  .validator(listSalesSchema)
  .handler(async ({ data }): Promise<Result<Page<SaleListItem>>> => {
    const caller = await requireActionServer("sales.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("sales")
      .select(LIST_SELECT, { count: "exact" })
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.status !== ALL) query = query.eq("status", data.status);
    if (data.channel) query = query.eq("channel", data.channel);
    if (data.from) query = query.gte("sale_date", data.from);
    if (data.to) query = query.lte("sale_date", data.to);

    const search = cleanSearch(data.search);
    if (search) {
      const { data: customers } = await caller.supabase
        .from("customers")
        .select("id")
        .ilike("name", `%${search}%`)
        .limit(50);
      const ids = (customers ?? []).map((row) => row.id as string);
      query = query.or(
        ids.length > 0
          ? `number.ilike.%${search}%,customer_id.in.(${ids.join(",")})`
          : `number.ilike.%${search}%`,
      );
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as vendas.");
    return {
      ok: true,
      total: count ?? 0,
      rows: (rows as unknown as Record<string, unknown>[]).map(toListItem),
    };
  });

/** Purchases of a customer (confirmed sales, with what was returned). */
export const listCustomerSales = createServerFn({ method: "GET" })
  .validator(customerSalesSchema)
  .handler(async ({ data }): Promise<Result<{ sales: SaleListItem[]; netCents: number }>> => {
    const caller = await requireActionServer("sales.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("sales")
      .select(LIST_SELECT)
      .eq("customer_id", data.customerId)
      .order("sale_date", { ascending: false })
      .limit(50);
    if (error) return fail(error, "Não foi possível carregar as compras.");

    const sales = (rows as unknown as Record<string, unknown>[]).map(toListItem);
    const netCents = sales
      .filter((sale) => sale.status === SaleStatus.Confirmed)
      .reduce((sum, sale) => sum + sale.totalCents - sale.returnedCents, 0);
    return { ok: true, sales, netCents };
  });

export const getSale = createServerFn({ method: "GET" })
  .validator(saleIdSchema)
  .handler(async ({ data }): Promise<Result<{ sale: SaleDetail }>> => {
    const caller = await requireActionServer("sales.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("sales")
      .select("*, customers(id, name), orders(id, number)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a venda.");
    if (!row) return notFound("Venda não encontrada.");

    const [items, returns, returnItems, costs, margin] = await Promise.all([
      caller.supabase.from("sale_items").select("*").eq("sale_id", data.id).order("line_no"),
      caller.supabase
        .from("sale_returns")
        .select("id, reason, restocked, credit_cents, created_at")
        .eq("sale_id", data.id)
        .order("created_at", { ascending: false }),
      caller.supabase
        .from("sale_return_items")
        .select("sale_item_id, quantity, sale_returns!inner(sale_id)")
        .eq("sale_returns.sale_id", data.id),
      caller.supabase.from("sale_item_costs").select("sale_item_id, cost_cents, quality"),
      caller.supabase
        .from("sale_margin")
        .select("cost_cents, margin_cents, provisional")
        .eq("sale_id", data.id)
        .maybeSingle(),
    ]);
    const failure = items.error ?? returns.error ?? returnItems.error;
    if (failure) return fail(failure, "Não foi possível carregar a venda.");

    const returned = new Map<string, number>();
    for (const item of returnItems.data ?? []) {
      const key = item.sale_item_id as string;
      returned.set(key, (returned.get(key) ?? 0) + num(item.quantity));
    }
    const costByItem = new Map(
      (costs.data ?? []).map((item) => [item.sale_item_id as string, item]),
    );

    const customer = one(
      row.customers as { id: string; name: string } | { id: string; name: string }[] | null,
    );
    const order = one(
      row.orders as { id: string; number: string } | { id: string; number: string }[] | null,
    );
    const returnedCents = (returns.data ?? []).reduce(
      (sum, item) => sum + num(item.credit_cents),
      0,
    );

    return {
      ok: true,
      sale: {
        id: row.id as string,
        number: row.number as string,
        saleDate: row.sale_date as string,
        status: row.status as SaleStatus,
        customer,
        channel: row.channel as string,
        channelRef: row.channel_ref as string | null,
        order,
        subtotalCents: num(row.subtotal_cents),
        discountCents: num(row.discount_cents),
        shippingCents: num(row.shipping_cents),
        totalCents: num(row.total_cents),
        returnedCents,
        zeroReason: row.zero_reason as string | null,
        voidReason: row.void_reason as string | null,
        createdAt: row.created_at as string,
        items: (items.data ?? []).map((item): SaleItem => {
          const cost = costByItem.get(item.id as string);
          return {
            id: item.id as string,
            lineNo: item.line_no as number,
            variantId: (item.variant_id as string | null) ?? null,
            sku: item.sku as string,
            description: item.description as string,
            quantity: item.quantity as number,
            returned: returned.get(item.id as string) ?? 0,
            unitPriceCents: item.unit_price_cents as number,
            discountCents: item.discount_cents as number,
            costCents: cost ? (cost.cost_cents === null ? null : num(cost.cost_cents)) : null,
            costQuality: (cost?.quality as SaleItem["costQuality"]) ?? null,
          };
        }),
        returns: (returns.data ?? []).map((item) => ({
          id: item.id as string,
          reason: item.reason as string,
          restocked: Boolean(item.restocked),
          creditCents: num(item.credit_cents),
          createdAt: item.created_at as string,
        })),
        margin: margin.data
          ? {
              costCents: margin.data.cost_cents === null ? null : num(margin.data.cost_cents),
              marginCents: num(margin.data.margin_cents),
              provisional: Boolean(margin.data.provisional),
            }
          : null,
      },
    };
  });

export const searchSaleVariants = createServerFn({ method: "GET" })
  .validator(searchSaleVariantsSchema)
  .handler(async ({ data }): Promise<Result<Page<SaleCatalogVariant>>> => {
    const caller = await requireActionServer("sales.create");
    if (!caller) return denied;

    const [offset] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("search_sale_variants", {
      p_fair: data.fairId ?? null,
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
    const list = (rows ?? []) as Record<string, unknown>[];
    return {
      ok: true,
      total: Number(list[0]?.["total"] ?? 0),
      rows: list.map(toSaleCatalogVariant),
    };
  });

/** What the catalog filters can offer for the current search. */
export const getSaleCatalogFacets = createServerFn({ method: "GET" })
  .validator(saleCatalogFacetsSchema)
  .handler(async ({ data }): Promise<Result<{ facets: SaleCatalogFacets }>> => {
    const caller = await requireActionServer("sales.create");
    if (!caller) return denied;

    const { data: facets, error } = await caller.supabase.rpc("sale_catalog_facets", {
      p_fair: data.fairId ?? null,
      p_search: data.search ?? "",
      p_category: data.categoryId ?? null,
      p_collection: data.collectionId ?? null,
      p_in_stock: data.inStock ?? false,
    });
    if (error) return fail(error, "Não foi possível carregar os filtros.");
    return { ok: true, facets: facets as SaleCatalogFacets };
  });

export const createSale = createServerFn({ method: "POST" })
  .validator(createSaleSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("sales.create");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("create_sale", {
      p_channel: data.channel,
      p_channel_ref: data.channelRef ?? null,
      p_customer: data.customerId,
      p_items: data.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents ?? null,
      })),
      p_discount_cents: data.discountCents ?? 0,
      p_discount_percent: data.discountPercent ?? 0,
      p_shipping_cents: data.shippingCents ?? 0,
      p_zero_reason: data.zeroReason ?? null,
      p_payments: data.payments.map((line) => ({
        method: line.method,
        amountCents: line.amountCents,
        verified: line.verified ?? false,
        tenderedCents: line.tenderedCents ?? null,
        reference: line.reference ?? null,
        effectiveDate: line.effectiveDate ?? null,
      })),
      p_due: data.dueDate,
      p_idem: data.idempotencyKey,
      p_fair: data.fairId ?? null,
    });
    if (error) return fail(error, "Não foi possível concluir a venda.");
    return { ok: true, id: id as string };
  });

export const voidSale = createServerFn({ method: "POST" })
  .validator(voidSaleSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("sales.void");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("void_sale", {
      p_sale: data.id,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível anular a venda.");
    return { ok: true };
  });

export const registerSaleReturn = createServerFn({ method: "POST" })
  .validator(returnSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("sales.void");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("register_sale_return", {
      p_sale: data.saleId,
      p_items: data.items,
      p_reason: data.reason,
      p_restock: data.restock,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registrar a devolução.");
    return { ok: true };
  });
