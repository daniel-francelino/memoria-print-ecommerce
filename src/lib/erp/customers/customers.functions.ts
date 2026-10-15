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
  createCustomerSchema,
  customerIdSchema,
  customerOrdersSchema,
  findMatchesSchema,
  listCustomersSchema,
  searchCustomersSchema,
  setCustomerStatusSchema,
  updateCustomerSchema,
} from "./schemas";
import type {
  Customer,
  CustomerListItem,
  CustomerMatch,
  CustomerOrderSummary,
  CustomerSource,
} from "./types";
import { ALL } from "@/lib/shared/enums";
import { CustomerStatus } from "./types";

const COLUMNS =
  "id, name, email, phone, phone_country, instagram, birth_date, address_recipient, address_line1, address_line2, postal_code, city, country, source_id, source_ref, notes, status, created_at, customer_sources(name)";

const sourceName = (value: unknown) =>
  ((Array.isArray(value) ? value[0] : value) as { name: string } | null)?.name ?? null;

const toCustomer = (row: Record<string, unknown>): Customer => ({
  id: row["id"] as string,
  name: row["name"] as string,
  email: row["email"] as string | null,
  phone: row["phone"] as string | null,
  phoneCountry: row["phone_country"] as string | null,
  instagram: row["instagram"] as string | null,
  birthDate: row["birth_date"] as string | null,
  address: {
    recipient: (row["address_recipient"] as string | null) ?? "",
    line1: (row["address_line1"] as string | null) ?? "",
    line2: (row["address_line2"] as string | null) ?? "",
    postalCode: (row["postal_code"] as string | null) ?? "",
    city: (row["city"] as string | null) ?? "",
    country: (row["country"] as string | null) ?? "",
  },
  sourceId: row["source_id"] as string | null,
  sourceName: sourceName(row["customer_sources"]),
  sourceRef: row["source_ref"] as string | null,
  notes: row["notes"] as string | null,
  status: row["status"] as CustomerStatus,
  createdAt: row["created_at"] as string,
});

export const listCustomers = createServerFn({ method: "GET" })
  .validator(listCustomersSchema)
  .handler(async ({ data }): Promise<Result<Page<CustomerListItem>>> => {
    const caller = await requireActionServer("customers.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("customers")
      .select("id, name, email, phone, instagram, status, created_at, customer_sources(name)", {
        count: "exact",
      })
      .order("name")
      .order("id")
      .range(from, to);

    if (data.status !== ALL) query = query.eq("status", data.status);
    if (data.sourceId) query = query.eq("source_id", data.sourceId);

    // Name, email, or phone digits (so "912 345" finds "+351 912 345 678").
    const search = cleanSearch(data.search);
    if (search) {
      const digits = search.replace(/\D/g, "");
      const parts = [
        `name.ilike.%${search}%`,
        `email.ilike.%${search}%`,
        `instagram.ilike.%${search}%`,
      ];
      if (digits.length >= 3) parts.push(`phone_norm.ilike.%${digits}%`);
      query = query.or(parts.join(","));
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar os clientes.");

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        id: row.id as string,
        name: row.name as string,
        email: row.email as string | null,
        phone: row.phone as string | null,
        instagram: row.instagram as string | null,
        status: row.status as CustomerStatus,
        sourceName: sourceName(row.customer_sources),
        createdAt: row.created_at as string,
      })),
    };
  });

export const listCustomerSources = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ sources: CustomerSource[] }>> => {
    const caller = await requireActionServer("customers.view");
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("customer_sources")
      .select("id, name")
      .eq("status", "active")
      .order("sort_order");
    if (error) return fail(error);
    return {
      ok: true,
      sources: data.map((row) => ({ id: row.id as string, name: row.name as string })),
    };
  },
);

export const getCustomer = createServerFn({ method: "GET" })
  .validator(customerIdSchema)
  .handler(async ({ data }): Promise<Result<{ customer: Customer }>> => {
    const caller = await requireActionServer("customers.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("customers")
      .select(COLUMNS)
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar o cliente.");
    if (!row) return notFound("Cliente não encontrado.");
    return { ok: true, customer: toCustomer(row) };
  });

/** Customers sharing the email or the phone. Only people who can see customers get matches. */
export const findCustomerMatches = createServerFn({ method: "POST" })
  .validator(findMatchesSchema)
  .handler(async ({ data }): Promise<Result<{ matches: CustomerMatch[] }>> => {
    const caller = await requireActionServer("customers.view");
    if (!caller) return { ok: true, matches: [] };

    const { data: rows, error } = await caller.supabase.rpc("find_customer_matches", {
      p_email: data.email || null,
      p_phone: data.phone || null,
      p_exclude: data.excludeId ?? null,
    });
    if (error) return fail(error);

    return {
      ok: true,
      matches: ((rows ?? []) as Record<string, unknown>[]).map((row) => ({
        id: row["id"] as string,
        name: row["name"] as string,
        email: row["email"] as string | null,
        phone: row["phone"] as string | null,
        status: row["status"] as CustomerStatus,
        matchedBy: row["matched_by"] as "email" | "phone",
      })),
    };
  });

const toRow = (data: {
  name: string;
  email?: string | undefined;
  phone?: string | undefined;
  phoneCountry?: string | undefined;
  instagram?: string | undefined;
  birthDate?: string | undefined;
  addressRecipient?: string | undefined;
  addressLine1?: string | undefined;
  addressLine2?: string | undefined;
  postalCode?: string | undefined;
  city?: string | undefined;
  country?: string | undefined;
  sourceId?: string | null | undefined;
  sourceRef?: string | undefined;
  notes?: string | undefined;
}) => ({
  name: data.name,
  email: data.email ?? null,
  phone: data.phone ?? null,
  // A country only goes with a number.
  phone_country: data.phone ? (data.phoneCountry ?? null) : null,
  instagram: data.instagram ?? null,
  birth_date: data.birthDate ?? null,
  address_recipient: data.addressRecipient ?? null,
  address_line1: data.addressLine1 ?? null,
  address_line2: data.addressLine2 ?? null,
  postal_code: data.postalCode ?? null,
  city: data.city ?? null,
  country: data.country ?? null,
  source_id: data.sourceId ?? null,
  source_ref: data.sourceRef ?? null,
  notes: data.notes ?? null,
});

export const createCustomer = createServerFn({ method: "POST" })
  .validator(createCustomerSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("customers.create");
    if (!caller) return denied;

    const { duplicateReason, ...fields } = data;
    const { data: row, error } = await caller.supabase
      .from("customers")
      .insert(toRow(fields))
      .select("id")
      .single();
    if (error) return fail(error);

    const id = row.id as string;
    if (duplicateReason) {
      await caller.supabase.rpc("note_customer_duplicate", {
        p_customer: id,
        p_reason: duplicateReason,
      });
    }
    return { ok: true, id };
  });

export const updateCustomer = createServerFn({ method: "POST" })
  .validator(updateCustomerSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("customers.update");
    if (!caller) return denied;

    const { id, ...fields } = data;
    const { data: rows, error } = await caller.supabase
      .from("customers")
      .update(toRow(fields))
      .eq("id", id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return notFound("Cliente não encontrado.");
    return { ok: true };
  });

/** Archiving needs `customers.delete`; reactivating needs `customers.update`. */
export const setCustomerStatus = createServerFn({ method: "POST" })
  .validator(setCustomerStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(
      data.status === CustomerStatus.Archived ? "customers.delete" : "customers.update",
    );
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("customers")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return notFound("Cliente não encontrado.");
    return { ok: true };
  });

/** Only customers without any reference can be deleted; everyone else is archived. */
export const deleteCustomer = createServerFn({ method: "POST" })
  .validator(customerIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("customers.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("customers")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) {
      const failure = fail(error, "Não foi possível excluir o cliente.");
      return failure.code === "in_use"
        ? { ...failure, message: "Este cliente tem encomendas: arquive-o em vez de o excluir." }
        : failure;
    }
    if (!rows?.length) return notFound("Cliente não encontrado.");
    return { ok: true };
  });

/** Quick search used when picking a customer for an order (active customers only). */
export const searchCustomers = createServerFn({ method: "GET" })
  .validator(searchCustomersSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{
        customers: { id: string; name: string; email: string | null; phone: string | null }[];
      }>
    > => {
      const caller = await requireActionServer("customers.view");
      if (!caller) return denied;

      let query = caller.supabase
        .from("customers")
        .select("id, name, email, phone")
        .eq("status", "active")
        .order("name")
        .limit(10);

      const search = cleanSearch(data.search);
      if (search) {
        const digits = search.replace(/\D/g, "");
        const parts = [`name.ilike.%${search}%`, `email.ilike.%${search}%`];
        if (digits.length >= 3) parts.push(`phone_norm.ilike.%${digits}%`);
        query = query.or(parts.join(","));
      }

      const { data: rows, error } = await query;
      if (error) return fail(error);
      return {
        ok: true,
        customers: rows.map((row) => ({
          id: row.id as string,
          name: row.name as string,
          email: row.email as string | null,
          phone: row.phone as string | null,
        })),
      };
    },
  );

/** Orders of a customer, read from the orders themselves. Needs `orders.view`. */
export const getCustomerOrders = createServerFn({ method: "GET" })
  .validator(customerOrdersSchema)
  .handler(async ({ data }): Promise<Result<Page<CustomerOrderSummary>>> => {
    const caller = await requireActionServer(["customers.view"]);
    if (!caller) return denied;

    const allowed =
      (await caller.supabase.rpc("has_action", { p_action: "orders.view" })).data === true;
    if (!allowed) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    const {
      data: rows,
      count,
      error,
    } = await caller.supabase
      .from("orders")
      .select("id, number, status, due_date", { count: "exact" })
      .eq("customer_id", data.customerId)
      .order("created_at", { ascending: false })
      .range(from, to);
    if (error) return fail(error);

    const ids = rows.map((row) => row.id as string);
    const totals = new Map<string, number>();
    if (ids.length > 0) {
      const { data: sums } = await caller.supabase
        .from("order_totals")
        .select("order_id, current_cents")
        .in("order_id", ids);
      for (const sum of sums ?? []) totals.set(sum.order_id as string, Number(sum.current_cents));
    }

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        id: row.id as string,
        number: row.number as string,
        status: row.status as string,
        dueDate: row.due_date as string | null,
        totalCents: totals.get(row.id as string) ?? 0,
      })),
    };
  });
