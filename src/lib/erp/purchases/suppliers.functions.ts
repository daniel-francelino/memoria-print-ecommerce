import { createServerFn } from "@tanstack/react-start";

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
  listSuppliersSchema,
  saveSupplierItemSchema,
  saveSupplierSchema,
  searchPurchasableSchema,
  setSupplierStatusSchema,
  supplierIdSchema,
  supplierItemIdSchema,
} from "./schemas";
import type {
  PurchasableItem,
  Supplier,
  SupplierItem,
  SupplierKind,
  SupplierListItem,
  SupplierOption,
  SupplierStatus,
} from "./types";
import { ALL } from "@/lib/shared/enums";

const COLUMNS =
  "id, name, kind, contact_name, email, phone, address, website, tax_id, lead_time_days, min_order_cents, free_shipping_cents, payment_terms_days, notes, status, created_at";

const nullable = (value: unknown) => (value === null || value === undefined ? null : Number(value));

const toSupplier = (row: Record<string, unknown>): Supplier => ({
  id: row["id"] as string,
  name: row["name"] as string,
  kind: row["kind"] as SupplierKind,
  contactName: (row["contact_name"] as string | null) ?? null,
  email: (row["email"] as string | null) ?? null,
  phone: (row["phone"] as string | null) ?? null,
  address: (row["address"] as string | null) ?? null,
  website: (row["website"] as string | null) ?? null,
  taxId: (row["tax_id"] as string | null) ?? null,
  leadTimeDays: nullable(row["lead_time_days"]),
  minOrderCents: nullable(row["min_order_cents"]),
  freeShippingCents: nullable(row["free_shipping_cents"]),
  paymentTermsDays: nullable(row["payment_terms_days"]),
  notes: (row["notes"] as string | null) ?? null,
  status: row["status"] as SupplierStatus,
  createdAt: row["created_at"] as string,
});

const ITEM_COLUMNS =
  "id, supplier_id, stock_item_id, name, code, url, unit_label, unit_factor, price_cents, last_price_cents, last_paid_on, min_order_qty, lead_time_days, preferred, status, suppliers(name), stock_items(name)";

const nameOf = (value: unknown) =>
  ((Array.isArray(value) ? value[0] : value) as { name: string } | null)?.name ?? null;

export const toSupplierItem = (row: Record<string, unknown>): SupplierItem => ({
  id: row["id"] as string,
  supplierId: row["supplier_id"] as string,
  supplierName: nameOf(row["suppliers"]),
  stockItemId: (row["stock_item_id"] as string | null) ?? null,
  stockItemName: nameOf(row["stock_items"]),
  name: row["name"] as string,
  code: (row["code"] as string | null) ?? null,
  url: (row["url"] as string | null) ?? null,
  unitLabel: row["unit_label"] as string,
  unitFactor: Number(row["unit_factor"]),
  priceCents: nullable(row["price_cents"]),
  lastPriceCents: nullable(row["last_price_cents"]),
  lastPaidOn: (row["last_paid_on"] as string | null) ?? null,
  minOrderQty: nullable(row["min_order_qty"]),
  leadTimeDays: nullable(row["lead_time_days"]),
  preferred: Boolean(row["preferred"]),
  status: row["status"] as SupplierStatus,
});

export const listSuppliers = createServerFn({ method: "GET" })
  .validator(listSuppliersSchema)
  .handler(async ({ data }): Promise<Result<Page<SupplierListItem>>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("suppliers")
      .select("id, name, kind, email, phone, lead_time_days, status", { count: "exact" })
      .range(from, to);
    query = applySort(query, data, { name: "name", kind: "kind", lead: "lead_time_days" })
      .order("name")
      .order("id");
    if (data.status !== ALL) query = query.eq("status", data.status);
    if (data.kind) query = query.eq("kind", data.kind);
    const search = cleanSearch(data.search);
    if (search)
      query = query.or(
        `name.ilike.%${search}%,email.ilike.%${search}%,contact_name.ilike.%${search}%`,
      );

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar os fornecedores.");

    // Purchases still to arrive, per supplier of this page.
    const ids = rows.map((row) => row.id as string);
    const open = new Map<string, number>();
    if (ids.length > 0) {
      const { data: purchases } = await caller.supabase
        .from("purchase_overview")
        .select("supplier_id")
        .in("supplier_id", ids)
        .in("effective_status", ["ordered", "partial"]);
      for (const row of purchases ?? []) {
        const key = row.supplier_id as string;
        open.set(key, (open.get(key) ?? 0) + 1);
      }
    }

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        id: row.id as string,
        name: row.name as string,
        kind: row.kind as SupplierKind,
        email: (row.email as string | null) ?? null,
        phone: (row.phone as string | null) ?? null,
        leadTimeDays: nullable(row.lead_time_days),
        status: row.status as SupplierStatus,
        openPurchases: open.get(row.id as string) ?? 0,
      })),
    };
  });

/** Active suppliers, to choose one in a form. */
export const listSupplierOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ suppliers: SupplierOption[] }>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("suppliers")
      .select("id, name, lead_time_days")
      .eq("status", "active")
      .order("name")
      .limit(500);
    if (error) return fail(error, "Não foi possível carregar os fornecedores.");
    return {
      ok: true,
      suppliers: data.map((row) => ({
        id: row.id as string,
        name: row.name as string,
        leadTimeDays: nullable(row.lead_time_days),
      })),
    };
  },
);

export const getSupplier = createServerFn({ method: "GET" })
  .validator(supplierIdSchema)
  .handler(async ({ data }): Promise<Result<{ supplier: Supplier; items: SupplierItem[] }>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("suppliers")
      .select(COLUMNS)
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar o fornecedor.");
    if (!row) return { ok: false, message: "Fornecedor não encontrado." };

    const { data: items } = await caller.supabase
      .from("supplier_items")
      .select(ITEM_COLUMNS)
      .eq("supplier_id", data.id)
      .order("name")
      .limit(500);
    return {
      ok: true,
      supplier: toSupplier(row),
      items: (items ?? []).map((item) => toSupplierItem(item as Record<string, unknown>)),
    };
  });

export const saveSupplier = createServerFn({ method: "POST" })
  .validator(saveSupplierSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;

    const values = {
      name: data.name,
      kind: data.kind,
      contact_name: data.contactName ?? null,
      email: data.email ?? null,
      phone: data.phone ?? null,
      address: data.address ?? null,
      website: data.website ?? null,
      tax_id: data.taxId ?? null,
      lead_time_days: data.leadTimeDays ?? null,
      min_order_cents: data.minOrderCents ?? null,
      free_shipping_cents: data.freeShippingCents ?? null,
      payment_terms_days: data.paymentTermsDays ?? null,
      notes: data.notes ?? null,
    };

    if (data.id) {
      const { data: rows, error } = await caller.supabase
        .from("suppliers")
        .update(values)
        .eq("id", data.id)
        .select("id");
      if (error) return fail(error, "Não foi possível salvar o fornecedor.");
      if (!rows?.length) return { ok: false, message: "Fornecedor não encontrado." };
      return { ok: true, id: data.id };
    }
    const { data: row, error } = await caller.supabase
      .from("suppliers")
      .insert(values)
      .select("id")
      .single();
    if (error) return fail(error, "Não foi possível salvar o fornecedor.");
    return { ok: true, id: row.id as string };
  });

export const setSupplierStatus = createServerFn({ method: "POST" })
  .validator(setSupplierStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase
      .from("suppliers")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Fornecedor não encontrado." };
    return { ok: true };
  });

/** Only suppliers without purchases or expenses can be deleted; the others are made inactive. */
export const deleteSupplier = createServerFn({ method: "POST" })
  .validator(supplierIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase
      .from("suppliers")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) {
      return {
        ok: false,
        message: error.message.includes("foreign key")
          ? "Este fornecedor tem compras ou despesas: inative-o em vez de o excluir."
          : "Não foi possível excluir o fornecedor.",
      };
    }
    if (!rows?.length) return { ok: false, message: "Fornecedor não encontrado." };
    return { ok: true };
  });

export const saveSupplierItem = createServerFn({ method: "POST" })
  .validator(saveSupplierItemSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("save_supplier_item", {
      p_id: data.id ?? null,
      p_supplier: data.supplierId,
      p_stock_item: data.stockItemId,
      p_name: data.name,
      p_code: data.code ?? null,
      p_url: data.url ?? null,
      p_unit_label: data.unitLabel,
      p_unit_factor: data.unitFactor,
      p_price: data.priceCents ?? null,
      p_min_qty: data.minOrderQty ?? null,
      p_lead: data.leadTimeDays ?? null,
      p_preferred: data.preferred,
      p_status: data.status,
    });
    if (error) return fail(error, "Não foi possível salvar o artigo.");
    return { ok: true, id: id as string };
  });

export const deleteSupplierItem = createServerFn({ method: "POST" })
  .validator(supplierItemIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("supply.manage");
    if (!caller) return denied;
    const { error } = await caller.supabase.from("supplier_items").delete().eq("id", data.id);
    if (error) return fail(error, "Não foi possível excluir o artigo.");
    return { ok: true };
  });

/** Items that can be put in a purchase, with what each supplier asks for them. */
export const searchPurchasable = createServerFn({ method: "GET" })
  .validator(searchPurchasableSchema)
  .handler(async ({ data }): Promise<Result<{ items: PurchasableItem[]; total: number }>> => {
    const caller = await requireActionServer("supply.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("stock_items")
      .select("id, name, kind, unit, track_quantity", { count: "exact" })
      .in("kind", ["material", "packaging"])
      .eq("status", "active")
      .order("name")
      .order("id")
      .range(from, to);
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("name", `%${search}%`);
    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível procurar os itens.");

    const ids = rows.map((row) => row.id as string);
    let offers: SupplierItem[] = [];
    if (ids.length > 0) {
      const { data: found } = await caller.supabase
        .from("supplier_items")
        .select(ITEM_COLUMNS)
        .in("stock_item_id", ids)
        .eq("status", "active")
        .limit(500);
      offers = (found ?? []).map((row) => toSupplierItem(row as Record<string, unknown>));
    }

    const items = rows.map((row) => ({
      id: row.id as string,
      name: row.name as string,
      kind: row.kind as "material" | "packaging",
      unit: row.unit as string,
      tracked: Boolean(row.track_quantity),
      suppliers: offers
        .filter((offer) => offer.stockItemId === row.id)
        .sort((a, b) => Number(b.preferred) - Number(a.preferred)),
    }));
    return { ok: true, items, total: count ?? 0 };
  });
