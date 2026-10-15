import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { isDocumentMime } from "@/lib/shared/media/limits";
import { signUrls } from "@/lib/shared/media/signing";
import {
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

/** A reference file of some order, as the media library lists it (read only). */
export type OrderLibraryItem = {
  id: string;
  title: string;
  mime: string;
  sizeBytes: number;
  createdAt: string;
  source: "team" | "customer";
  orderId: string;
  orderNumber: string;
  customerName: string | null;
  thumbUrl: string | null;
  displayUrl: string | null;
};

const listSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(48),
  search: z.string().trim().max(80).optional(),
});

type OrderRef = { number: string; customers: { name: string } | { name: string }[] | null };

/**
 * The reference files of every order, newest first, for the "Encomendas" section of the media
 * library. They are private to their order: here they can only be seen and opened, never used on a
 * product, shared or moved. Needs `orders.view`.
 */
export const listOrderLibrary = createServerFn({ method: "GET" })
  .validator(listSchema)
  .handler(async ({ data }): Promise<Result<Page<OrderLibraryItem>>> => {
    const caller = await requireActionServer("orders.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("order_attachments")
      .select(
        "id, order_id, title, mime, size_bytes, created_at, source, storage_key, thumb_key, display_key, orders(number, customers(name))",
        { count: "exact" },
      )
      .eq("status", "active")
      .eq("purpose", "reference")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);

    const search = cleanSearch(data.search);
    if (search) {
      // The title, or the number of the order the file belongs to.
      const { data: orders } = await caller.supabase
        .from("orders")
        .select("id")
        .ilike("number", `%${search}%`)
        .limit(200);
      const ids = (orders ?? []).map((row) => row["id"] as string);
      query = query.or(
        [
          `title.ilike.%${search}%`,
          ...(ids.length > 0 ? [`order_id.in.(${ids.join(",")})`] : []),
        ].join(","),
      );
    }

    const { data: rows, error, count } = await query;
    if (error) return fail(error, "Não foi possível carregar as referências das encomendas.");

    const list = rows ?? [];
    const links = await signUrls(
      caller,
      list
        .filter((row) => !isDocumentMime(String(row["mime"])))
        .flatMap((row) => [
          row["thumb_key"] as string | null,
          row["display_key"] as string | null,
          row["storage_key"] as string,
        ]),
    );
    const own = (key: unknown) => (typeof key === "string" ? (links.get(key) ?? null) : null);

    return {
      ok: true,
      rows: list.map((row) => {
        const document = isDocumentMime(String(row["mime"]));
        const raw = row["orders"] as unknown as OrderRef | OrderRef[] | null;
        const order = Array.isArray(raw) ? raw[0] : raw;
        const customer = Array.isArray(order?.customers) ? order.customers[0] : order?.customers;
        const display = document ? null : (own(row["display_key"]) ?? own(row["storage_key"]));
        return {
          id: row["id"] as string,
          title: row["title"] as string,
          mime: row["mime"] as string,
          sizeBytes: Number(row["size_bytes"]),
          createdAt: row["created_at"] as string,
          source: row["source"] as OrderLibraryItem["source"],
          orderId: row["order_id"] as string,
          orderNumber: order?.number ?? "",
          customerName: customer?.name ?? null,
          thumbUrl: document ? null : (own(row["thumb_key"]) ?? display),
          displayUrl: display,
        };
      }),
      total: count ?? 0,
    };
  });
