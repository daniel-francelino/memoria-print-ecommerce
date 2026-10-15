import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { z } from "zod";

import {
  denied,
  fail,
  parseOutput,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";

import {
  listRequestsSchema,
  requestIdSchema,
  updateRequestSchema,
} from "@/lib/shared/content/schemas";
import {
  REQUEST_STATUSES,
  type Language,
  type RequestStatus,
  type SiteCustomRequest,
} from "@/lib/shared/content/types";

const toRequest = (row: Record<string, unknown>): SiteCustomRequest => ({
  id: row["id"] as string,
  number: Number(row["number"]),
  name: row["name"] as string,
  email: (row["email"] as string | null) ?? null,
  phone: (row["phone"] as string | null) ?? null,
  language: row["language"] as Language,
  message: row["message"] as string,
  printRef: (row["print_ref"] as string | null) ?? null,
  status: row["status"] as RequestStatus,
  internalNote: (row["internal_note"] as string | null) ?? null,
  customerId: (row["customer_id"] as string | null) ?? null,
  customerName: (row["customer_name"] as string | null) ?? null,
  createdAt: row["created_at"] as string,
  handledAt: (row["handled_at"] as string | null) ?? null,
  handledByName: (row["handled_by_name"] as string | null) ?? null,
  version: Number(row["version"]),
});

/** Custom print requests sent by the site, the new ones first. */
export const listCustomRequests = createServerFn({ method: "GET" })
  .validator(listRequestsSchema)
  .handler(async ({ data }): Promise<Result<Page<SiteCustomRequest>>> => {
    const caller = await requireActionServer("site.requests");
    if (!caller) return denied;
    const [offset] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("site_custom_requests_page", {
      p_status: data.status ?? null,
      p_search: data.search ?? null,
      p_limit: data.pageSize,
      p_offset: offset,
    });
    if (error) return fail(error, "Não foi possível carregar os pedidos.");
    const list = rows ?? [];
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      total: Number(list[0]?.["total"] ?? 0),
      rows: list.map(toRequest),
    };
  });

/** How many requests there are in each status, for the filters. */
export const countCustomRequests = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ counts: Partial<Record<RequestStatus, number>> }>> => {
    const caller = await requireActionServer("site.requests");
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("site_custom_requests_counts");
    if (error) return fail(error, "Não foi possível contar os pedidos.");
    const parsed = parseOutput(
      z.array(z.object({ status: z.enum(REQUEST_STATUSES), total: z.coerce.number() })),
      data ?? [],
      "Não foi possível contar os pedidos.",
    );
    if (!parsed.ok) return parsed;
    const counts: Partial<Record<RequestStatus, number>> = {};
    for (const row of parsed.value) counts[row.status] = row.total;
    return { ok: true, counts };
  },
);

export const updateCustomRequest = createServerFn({ method: "POST" })
  .validator(updateRequestSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.requests");
    if (!caller) return denied;
    const { data: version, error } = await caller.supabase.rpc("site_update_custom_request", {
      p_id: data.id,
      p_status: data.status,
      p_note: data.note,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o pedido.");
    return { ok: true, version: Number(version) };
  });

/** Links the request to a customer of the ERP (the one with the same contact, or a new one). */
export const convertCustomRequest = createServerFn({ method: "POST" })
  .validator(requestIdSchema)
  .handler(async ({ data }): Promise<Result<{ customerId: string }>> => {
    const caller = await requireActionServer("site.requests");
    if (!caller) return denied;
    const { data: customerId, error } = await caller.supabase.rpc("site_convert_custom_request", {
      p_id: data.id,
    });
    if (error) return fail(error, "Não foi possível criar o cliente.");
    return { ok: true, customerId: customerId };
  });
