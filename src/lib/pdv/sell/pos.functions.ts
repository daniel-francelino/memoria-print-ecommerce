import type { Offer } from "@/lib/erp/catalog/types";
import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, rangeOf, type Page, type Result } from "@/lib/shared/server-utils";

import {
  cashMovementSchema,
  closeSessionSchema,
  openSessionSchema,
  posCatalogMenuSchema,
  posOrderSchema,
  posSaleSchema,
  posSessionHistorySchema,
  posSessionSalesSchema,
  reopenSessionSchema,
  saleKeySchema,
  searchPosVariantsSchema,
  sessionIdSchema,
} from "./schemas";
import type {
  PosMenuCategory,
  PosMovement,
  PosSale,
  PosSession,
  PosTotals,
  PosVariant,
} from "./types";
import { PosSessionStatus } from "@/lib/pdv/sell/types";

const num = (value: unknown) => Number(value ?? 0);
const nullableNum = (value: unknown) => (value === null || value === undefined ? null : num(value));

const toSession = (row: Record<string, unknown>): PosSession => ({
  id: row["id"] as string,
  number: num(row["number"]),
  status: row["status"] as PosSession["status"],
  channel: row["channel"] as string,
  fairId: (row["fair_id"] as string | null) ?? null,
  fairName: (row["fair_name"] as string | null) ?? null,
  openedBy: row["opened_by"] as string,
  openerName: (row["opener_name"] as string | null) ?? null,
  openedAt: row["opened_at"] as string,
  closedAt: (row["closed_at"] as string | null) ?? null,
  openingFloatCents: num(row["opening_float_cents"]),
  expectedCashCents: nullableNum(row["expected_cash_cents"]),
  countedCashCents: nullableNum(row["counted_cash_cents"]),
  differenceCents: nullableNum(row["difference_cents"]),
  salesCount: num(row["sales_count"]),
  salesCents: num(row["sales_cents"]),
  reopenedCount: num(row["reopened_count"]),
  blindCount: Boolean(row["blind_count"]),
});

/** Recent sessions: the caller's own, or every one for people who manage sessions. */
export const listPosSessions = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ sessions: PosSession[]; mine: PosSession | null }>> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const { data, error } = await caller.supabase.rpc("pos_sessions_list", { p_limit: 40 });
    if (error) return fail(error, "Não foi possível carregar as caixas.");
    const sessions = ((data ?? []) as Record<string, unknown>[]).map(toSession);
    const mine =
      sessions.find(
        (item) => item.status === PosSessionStatus.Open && item.openedBy === caller.userId,
      ) ?? null;
    return { ok: true, sessions, mine };
  },
);

/** Every visible session (own, or all for people who manage sessions), a page at a time. */
export const listPosSessionHistory = createServerFn({ method: "GET" })
  .validator(posSessionHistorySchema)
  .handler(async ({ data }): Promise<Result<Page<PosSession>>> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const [from] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("pos_sessions_page", {
      p_limit: data.pageSize,
      p_offset: from,
    });
    if (error) return fail(error, "Não foi possível carregar as sessões de caixa.");
    const list = (rows ?? []) as Record<string, unknown>[];
    return { ok: true, rows: list.map(toSession), total: num(list[0]?.["total"]) };
  });

export const getPosSessionTotals = createServerFn({ method: "GET" })
  .validator(sessionIdSchema)
  .handler(async ({ data }): Promise<Result<{ totals: PosTotals; movements: PosMovement[] }>> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const [totals, movements] = await Promise.all([
      caller.supabase.rpc("pos_session_totals", { p_session: data.id }),
      caller.supabase
        .from("pos_cash_movements")
        .select("id, kind, amount_cents, reason, created_at")
        .eq("session_id", data.id)
        .order("created_at", { ascending: false }),
    ]);
    if (totals.error) return fail(totals.error, "Não foi possível calcular a caixa.");
    if (movements.error) return fail(movements.error, "Não foi possível carregar os movimentos.");

    const row = ((totals.data ?? []) as Record<string, unknown>[])[0];
    if (!row) return { ok: false, message: "Caixa não encontrada." };
    return {
      ok: true,
      totals: {
        salesCount: num(row["sales_count"]),
        salesCents: num(row["sales_cents"]),
        cashCents: num(row["cash_cents"]),
        suppliesCents: num(row["supplies_cents"]),
        withdrawalsCents: num(row["withdrawals_cents"]),
        expectedCashCents: num(row["expected_cash_cents"]),
        byMethod: Object.fromEntries(
          Object.entries((row["by_method"] ?? {}) as Record<string, unknown>).map(
            ([method, value]) => [method, num(value)],
          ),
        ),
      },
      movements: (movements.data ?? []).map((item) => ({
        id: item.id as string,
        kind: item.kind as PosMovement["kind"],
        amountCents: num(item.amount_cents),
        reason: item.reason as string,
        createdAt: item.created_at as string,
      })),
    };
  });

export const openPosSession = createServerFn({ method: "POST" })
  .validator(openSessionSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("pos_open_session", {
      p_channel: data.channel,
      p_fair: data.fairId,
      p_float_cents: data.floatCents,
      p_device: data.deviceLabel ?? null,
      p_blind: data.blindCount,
    });
    if (error) return fail(error, "Não foi possível abrir a caixa.");
    return { ok: true, id: id as string };
  });

export const addPosCashMovement = createServerFn({ method: "POST" })
  .validator(cashMovementSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("pos_add_cash_movement", {
      p_session: data.sessionId,
      p_kind: data.kind,
      p_amount_cents: data.amountCents,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível registrar o movimento.");
    return { ok: true };
  });

export const closePosSession = createServerFn({ method: "POST" })
  .validator(closeSessionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("pos_close_session", {
      p_session: data.sessionId,
      p_counted_cents: data.countedCents,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível fechar a caixa.");
    return { ok: true };
  });

export const reopenPosSession = createServerFn({ method: "POST" })
  .validator(reopenSessionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("pos.manage_sessions");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("pos_reopen_session", {
      p_session: data.sessionId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível reabrir a caixa.");
    return { ok: true };
  });

export const createPosSale = createServerFn({ method: "POST" })
  .validator(posSaleSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("pos_create_sale", {
      p_session: data.sessionId,
      p_customer: data.customerId,
      p_items: data.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents ?? null,
      })),
      p_discount_cents: data.discountCents ?? 0,
      p_discount_percent: data.discountPercent ?? 0,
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
    });
    if (error) return fail(error, "Não foi possível concluir a venda.");
    return { ok: true, id: id as string };
  });

/** One page of the sell grid (infinite scroll): what the session can sell, or every variation for an order. */
export const searchPosVariants = createServerFn({ method: "GET" })
  .validator(searchPosVariantsSchema)
  .handler(async ({ data }): Promise<Result<Page<PosVariant>>> => {
    const caller = await requireActionServer(
      data.orders ? ["pos.use", "orders.create"] : ["pos.use", "sales.create"],
    );
    if (!caller) return denied;

    const [offset] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("pos_catalog_page", {
      p_session: data.sessionId,
      p_orders: data.orders ?? false,
      p_search: data.search ?? "",
      p_category: data.categoryId ?? null,
      p_collection: data.collectionId ?? null,
      p_offset: offset,
      p_limit: data.pageSize,
    });
    if (error) return fail(error, "Não foi possível pesquisar os artigos.");
    const list = (rows ?? []) as Record<string, unknown>[];
    return {
      ok: true,
      total: num(list[0]?.["total"]),
      rows: list.map((row) => ({
        id: row["id"] as string,
        sku: row["sku"] as string,
        productId: row["product_id"] as string,
        productName: row["product_name"] as string,
        label: row["label"] as string,
        priceCents: num(row["price_cents"]),
        // Made to order, or stock hidden from the viewer: nothing to count.
        available: num(row["available"]),
        categoryId: (row["category_id"] as string | null) ?? null,
        collectionId: (row["collection_id"] as string | null) ?? null,
        sold: num(row["sold"]),
        packId: (row["pack_id"] as string | null) ?? null,
        // The cart tells order lines apart by these: a direct sale never carries them.
        ...(data.orders
          ? {
              supply: row["supply"] as "stock" | "made_to_order",
              offer: row["offer"] as Offer,
            }
          : {}),
      })),
    };
  });

/** Categories with something to offer and the collections inside each, for the menu of the sell screen. */
export const listPosMenu = createServerFn({ method: "GET" })
  .validator(posCatalogMenuSchema)
  .handler(async ({ data }): Promise<Result<{ categories: PosMenuCategory[] }>> => {
    const caller = await requireActionServer(
      data.orders ? ["pos.use", "orders.create"] : ["pos.use", "sales.create"],
    );
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase.rpc("pos_catalog_menu", {
      p_session: data.sessionId,
      p_orders: data.orders ?? false,
    });
    if (error) return fail(error, "Não foi possível carregar as categorias.");
    const categories: PosMenuCategory[] = [];
    for (const row of (rows ?? []) as Record<string, unknown>[]) {
      const id = row["category_id"] as string;
      let category = categories.find((item) => item.id === id);
      if (!category) {
        // Rows come by collection, the named ones first: the first sample is a good picture for the category.
        category = {
          id,
          name: row["category_name"] as string,
          items: 0,
          sampleProductId: (row["sample_product"] as string | null) ?? null,
          collections: [],
        };
        categories.push(category);
      }
      const items = num(row["items"]);
      category.items += items;
      const collectionId = row["collection_id"] as string | null;
      if (collectionId) {
        category.collections.push({
          id: collectionId,
          name: row["collection_name"] as string,
          items,
        });
      }
    }
    for (const category of categories) {
      category.collections.sort((a, b) => a.name.localeCompare(b.name, "pt", { numeric: true }));
    }
    return { ok: true, categories };
  });

/** Did this attempt go through? Used when an answer was lost or the tab was closed mid-sale. */
export const findPosSaleByKey = createServerFn({ method: "GET" })
  .validator(saleKeySchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ sale: { id: string; number: string; totalCents: number } | null }>> => {
      const caller = await requireActionServer("pos.use");
      if (!caller) return denied;

      const { data: rows, error } = await caller.supabase.rpc("pos_sale_by_key", {
        p_key: data.key,
      });
      if (error) return fail(error, "Não foi possível verificar a venda.");
      const row = ((rows ?? []) as Record<string, unknown>[])[0];
      return {
        ok: true,
        sale: row
          ? {
              id: row["id"] as string,
              number: row["number"] as string,
              totalCents: num(row["total_cents"]),
            }
          : null,
      };
    },
  );

/** The sales made in a session, newest first, with what each one still owes or must give back. */
export const listPosSessionSales = createServerFn({ method: "GET" })
  .validator(posSessionSalesSchema)
  .handler(async ({ data }): Promise<Result<{ sales: PosSale[] }>> => {
    const caller = await requireActionServer("pos.use");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase.rpc("pos_session_sales", {
      p_session: data.sessionId,
    });
    if (error) return fail(error, "Não foi possível carregar as vendas da caixa.");
    return {
      ok: true,
      sales: ((rows ?? []) as Record<string, unknown>[]).map((row) => ({
        id: row["id"] as string,
        number: row["number"] as string,
        createdAt: row["created_at"] as string,
        status: row["status"] as PosSale["status"],
        customerName: (row["customer_name"] as string | null) ?? null,
        totalCents: num(row["total_cents"]),
        returnedCents: num(row["returned_cents"]),
        receivedCents: num(row["received_cents"]),
        toRefundCents: num(row["to_refund_cents"]),
        toCollectCents: num(row["to_collect_cents"]),
        receivableId: (row["receivable_id"] as string | null) ?? null,
        payments: Object.fromEntries(
          Object.entries((row["payments"] ?? {}) as Record<string, unknown>).map(([m, v]) => [
            m,
            num(v),
          ]),
        ),
      })),
    };
  });

/** Order from the cart: draft, confirmation and deposit in a single database transaction. */
export const createPosOrder = createServerFn({ method: "POST" })
  .validator(posOrderSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(["pos.use", "orders.create"]);
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("pos_create_order", {
      p_session: data.sessionId,
      p_customer: data.customerId,
      p_due: data.dueDate,
      p_responsible: data.responsibleId,
      p_notes: data.notes ?? null,
      p_delivery: data.deliveryMethod,
      p_terms: data.paymentTerms,
      p_items: data.items.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents ?? null,
        discountCents: item.discountCents ?? 0,
        briefing: item.briefing ?? null,
        personalization: item.personalization ?? null,
      })),
      p_payments: data.payments.map((line) => ({
        method: line.method,
        amountCents: line.amountCents,
        verified: line.verified ?? false,
        tenderedCents: line.tenderedCents ?? null,
        reference: line.reference ?? null,
        effectiveDate: line.effectiveDate ?? null,
      })),
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível criar a encomenda.");
    return { ok: true, id: id as string };
  });
