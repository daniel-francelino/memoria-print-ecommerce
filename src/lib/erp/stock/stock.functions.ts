import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { ALL } from "@/lib/shared/enums";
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
  createItemSchema,
  itemIdSchema,
  listMovementsSchema,
  listStockSchema,
  movementSchema,
  reverseSchema,
  setItemStatusSchema,
  updateItemSchema,
} from "./schemas";
import {
  MATERIALS,
  StockKind,
  StockStatus,
  type Movement,
  type MovementKind,
  type Reservation,
  type StockItem,
  type StockUnit,
  StockAvailability,
} from "./types";

const toItem = (row: Record<string, unknown>): StockItem => ({
  id: row["id"] as string,
  kind: row["kind"] as StockKind,
  variantId: row["variant_id"] as string | null,
  name: row["name"] as string,
  unit: row["unit"] as StockUnit,
  minQuantity: Number(row["min_quantity"]),
  status: row["status"] as StockStatus,
  physical: Number(row["physical"]),
  reserved: Number(row["reserved"]),
  available: Number(row["available"]),
  isLow: row["is_low"] as boolean,
  isEmpty: row["is_empty"] as boolean,
  tracked: row["track_quantity"] !== false,
  buyFlaggedAt: (row["buy_flagged_at"] as string | null) ?? null,
});

export const listStock = createServerFn({ method: "GET" })
  .validator(listStockSchema)
  .handler(async ({ data }): Promise<Result<Page<StockItem>>> => {
    const caller = await requireActionServer("stock.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("stock_overview")
      .select("*", { count: "exact" })
      .range(from, to);

    query = applySort(query, data, {
      name: "name",
      physical: "physical",
      reserved: "reserved",
      available: "available",
    })
      .order("name")
      .order("id");

    if (data.kind === MATERIALS) {
      query = query.in("kind", [StockKind.Material, StockKind.Packaging]);
    } else if (data.kind !== ALL) {
      query = query.eq("kind", data.kind);
    }
    if (data.status !== ALL) query = query.eq("status", data.status);
    if (data.collectionId !== ALL) query = query.eq("collection_id", data.collectionId);
    if (data.availability === StockAvailability.Low) query = query.eq("is_low", true);
    if (data.availability === StockAvailability.Empty) query = query.eq("is_empty", true);
    if (data.availability === StockAvailability.Ok) query = query.eq("is_low", false);

    const search = cleanSearch(data.search);
    if (search) query = query.ilike("name", `%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar o estoque.");
    return { ok: true, total: count ?? 0, rows: rows.map(toItem) };
  });

/** Every collection, for the stock list filter. */
export const listStockCollections = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ collections: { id: string; name: string }[] }>> => {
    const caller = await requireActionServer("stock.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("collections")
      .select("id, name")
      .order("name");
    if (error) return fail(error, "Não foi possível carregar as coleções.");
    return {
      ok: true,
      collections: rows.map((row) => ({ id: row.id as string, name: row.name as string })),
    };
  },
);

export const getStockItem = createServerFn({ method: "GET" })
  .validator(itemIdSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ item: StockItem; variant: { sku: string; productName: string } | null }>
    > => {
      const caller = await requireActionServer("stock.view");
      if (!caller) return denied;

      const { data: row, error } = await caller.supabase
        .from("stock_overview")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      if (error) return fail(error, "Não foi possível carregar o item.");
      if (!row) return { ok: false, message: "Item de estoque não encontrado." };

      let variant: { sku: string; productName: string } | null = null;
      if (row.variant_id) {
        const { data: v } = await caller.supabase
          .from("product_variants")
          .select("sku, products(name)")
          .eq("id", row.variant_id as string)
          .maybeSingle();
        if (v) {
          const product = (Array.isArray(v.products) ? v.products[0] : v.products) as {
            name: string;
          } | null;
          variant = { sku: v.sku as string, productName: product?.name ?? "" };
        }
      }
      return { ok: true, item: toItem(row), variant };
    },
  );

export const listMovements = createServerFn({ method: "GET" })
  .validator(listMovementsSchema)
  .handler(async ({ data }): Promise<Result<Page<Movement>>> => {
    const caller = await requireActionServer("stock.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("stock_movements")
      .select(
        "id, kind, quantity, counted_quantity, reason, origin_type, occurred_at, created_at, reverses_id",
        { count: "exact" },
      )
      .eq("item_id", data.itemId)
      .order("occurred_at", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.kind !== ALL) query = query.eq("kind", data.kind);
    if (data.from) query = query.gte("occurred_at", `${data.from}T00:00:00`);
    if (data.to) query = query.lte("occurred_at", `${data.to}T23:59:59`);
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("reason", `%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar o histórico.");

    // Which of these movements were already reversed (by any movement, on any page).
    const ids = rows.map((row) => row.id as string);
    const reversed = new Set<string>();
    if (ids.length > 0) {
      const { data: reversals } = await caller.supabase
        .from("stock_movements")
        .select("reverses_id")
        .in("reverses_id", ids);
      for (const reversal of reversals ?? []) reversed.add(reversal.reverses_id as string);
    }

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        id: row.id as string,
        kind: row.kind as MovementKind,
        quantity: Number(row.quantity),
        countedQuantity: row.counted_quantity === null ? null : Number(row.counted_quantity),
        reason: row.reason as string,
        originType: row.origin_type as string | null,
        occurredAt: row.occurred_at as string,
        createdAt: row.created_at as string,
        isReversed: reversed.has(row.id as string),
      })),
    };
  });

export const listReservations = createServerFn({ method: "GET" })
  .validator(itemIdSchema)
  .handler(async ({ data }): Promise<Result<{ reservations: Reservation[] }>> => {
    const caller = await requireActionServer("stock.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("stock_reservations")
      .select("id, origin_type, origin_id, quantity_initial, quantity_remaining, created_at")
      .eq("item_id", data.id)
      .eq("status", StockStatus.Active)
      .order("created_at");
    if (error) return fail(error);

    return {
      ok: true,
      reservations: rows.map((row) => ({
        id: row.id as string,
        originType: row.origin_type as string,
        originId: row.origin_id as string,
        quantityInitial: Number(row.quantity_initial),
        quantityRemaining: Number(row.quantity_remaining),
        createdAt: row.created_at as string,
      })),
    };
  });

export const createStockItem = createServerFn({ method: "POST" })
  .validator(createItemSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("stock.manage_items");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("stock_items")
      .insert({
        kind: data.kind,
        name: data.name,
        unit: data.unit,
        min_quantity: data.minQuantity,
        track_quantity: data.trackQuantity,
      })
      .select("id")
      .single();
    if (error) return fail(error);
    return { ok: true, id: row.id as string };
  });

export const updateStockItem = createServerFn({ method: "POST" })
  .validator(updateItemSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("stock.manage_items");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("stock_items")
      .update({
        name: data.name,
        unit: data.unit,
        min_quantity: data.minQuantity,
        track_quantity: data.trackQuantity,
      })
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Item de estoque não encontrado." };
    return { ok: true };
  });

export const setStockItemStatus = createServerFn({ method: "POST" })
  .validator(setItemStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("stock.manage_items");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("stock_items")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Item de estoque não encontrado." };
    return { ok: true };
  });

/** Only items that never had movements or reservations can be deleted. */
export const deleteStockItem = createServerFn({ method: "POST" })
  .validator(itemIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("stock.manage_items");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("stock_items")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) {
      return {
        ok: false,
        message: error.message.includes("foreign key")
          ? "Este item tem movimentos ou reservas: inative-o em vez de o excluir."
          : "Não foi possível excluir o item.",
      };
    }
    if (!rows?.length) return { ok: false, message: "Item de estoque não encontrado." };
    return { ok: true };
  });

/** Entry, exit or count. The database locks the item, so two exits cannot take the last unit. */
export const registerMovement = createServerFn({ method: "POST" })
  .validator(movementSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("stock.adjust");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("register_stock_movement", {
      p_item: data.itemId,
      p_kind: data.kind,
      p_quantity: data.quantity,
      p_reason: data.reason,
      p_occurred: data.occurredAt
        ? new Date(data.occurredAt).toISOString()
        : new Date().toISOString(),
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registrar o movimento.");
    return { ok: true, id: id as string };
  });

export const reverseMovement = createServerFn({ method: "POST" })
  .validator(reverseSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("stock.adjust");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("reverse_stock_movement", {
      p_movement: data.movementId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível estornar o movimento.");
    return { ok: true };
  });
