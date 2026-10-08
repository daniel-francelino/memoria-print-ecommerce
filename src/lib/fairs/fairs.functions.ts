import { createServerFn } from "@tanstack/react-start";

import { focusIds } from "@/lib/dashboard/focus";
import { requireActionServer } from "@/lib/auth/server-guards";
import { cleanSearch, denied, fail, rangeOf, type Page, type Result } from "@/lib/server-utils";

import {
  budgetIdSchema,
  budgetSchema,
  carrySchema,
  duplicateSchema,
  fairIdSchema,
  fairOptionsSchema,
  fairVariantsSchema,
  listFairsSchema,
  orderFairSchema,
  packingIdSchema,
  packingSchema,
  reinforceSchema,
  reserveSchema,
  returnSchema,
  saveFairSchema,
  setStatusSchema,
  stockSearchSchema,
  taskDoneSchema,
  taskIdSchema,
  taskSchema,
} from "./schemas";
import type {
  BudgetItem,
  FairBalance,
  FairDetail,
  FairEventRow,
  FairKind,
  FairListItem,
  FairOption,
  FairTask,
  PackingItem,
} from "./types";
import { FairStatus } from "./types";
import { Group } from "@/lib/reports/types";

const num = (value: unknown) => Number(value ?? 0);
const one = <T>(value: T | T[] | null): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : value;

const LIST_SELECT =
  "id, name, edition, kind, venue_name, starts_on, ends_on, status, archived, balance_closed_at, fair_series(name)";

const toListItem = (row: Record<string, unknown>): FairListItem => {
  const status = row["status"] as FairStatus;
  return {
    id: row["id"] as string,
    name: row["name"] as string,
    edition: row["edition"] as string | null,
    seriesName:
      one(row["fair_series"] as { name: string } | { name: string }[] | null)?.name ?? null,
    kind: row["kind"] as FairKind,
    venueName: row["venue_name"] as string | null,
    startsOn: row["starts_on"] as string | null,
    endsOn: row["ends_on"] as string | null,
    status,
    archived: Boolean(row["archived"]),
    balancePending: status === FairStatus.Held && row["balance_closed_at"] === null,
  };
};

export const listFairs = createServerFn({ method: "GET" })
  .validator(listFairsSchema)
  .handler(async ({ data }): Promise<Result<Page<FairListItem>>> => {
    const caller = await requireActionServer("fairs.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("fairs")
      .select(LIST_SELECT, { count: "exact" })
      .order("starts_on", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false })
      .range(from, to);

    if (!data.includeArchived) query = query.eq("archived", false);
    if (data.status === "active")
      query = query.in("status", ["evaluating", "applied", "confirmed"]);
    if (data.status === "held") query = query.eq("status", "held");
    if (data.status === "closed") query = query.in("status", ["cancelled", "rejected"]);
    if (data.focus) {
      const ids = await focusIds(caller.supabase, `fairs_${data.focus}`);
      if (!ids) return fail({ message: "focus" }, "Não foi possível carregar as feiras.");
      if (ids.length === 0) return { ok: true, total: 0, rows: [] };
      query = query.in("id", ids);
    }

    const search = cleanSearch(data.search);
    if (search)
      query = query.or(
        `name.ilike.%${search}%,venue_name.ilike.%${search}%,edition.ilike.%${search}%`,
      );

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as feiras.");
    return {
      ok: true,
      total: count ?? 0,
      rows: (rows as unknown as Record<string, unknown>[]).map(toListItem),
    };
  });

/** Small list to pick an edition (expenses, sales); only editions that can still receive records. */
export const listFairOptions = createServerFn({ method: "GET" })
  .validator(fairOptionsSchema)
  .handler(async ({ data }): Promise<Result<{ fairs: FairOption[] }>> => {
    const caller = await requireActionServer("fairs.view");
    if (!caller) return denied;

    let query = caller.supabase
      .from("fairs")
      .select("id, name, edition, status")
      .eq("archived", false)
      .neq("status", "rejected")
      .order("starts_on", { ascending: false, nullsFirst: true })
      .limit(20);
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("name", `%${search}%`);

    const { data: rows, error } = await query;
    if (error) return fail(error);
    return {
      ok: true,
      fairs: (rows ?? []).map((row) => ({
        id: row.id as string,
        name: row.name as string,
        edition: row.edition as string | null,
        status: row.status as FairStatus,
      })),
    };
  });

export const getFair = createServerFn({ method: "GET" })
  .validator(fairIdSchema)
  .handler(async ({ data }): Promise<Result<{ fair: FairDetail }>> => {
    const caller = await requireActionServer("fairs.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("fairs")
      .select("*, fair_series(name)")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a feira.");
    if (!row) return { ok: false, message: "Feira não encontrada." };

    const [tasks, budget, packing, events] = await Promise.all([
      caller.supabase.from("fair_tasks").select("*").eq("fair_id", data.id).order("created_at"),
      caller.supabase
        .from("fair_budget_items")
        .select("*")
        .eq("fair_id", data.id)
        .order(Group.Category),
      caller.supabase.from("fair_packing_status").select("*").eq("fair_id", data.id).order("name"),
      caller.supabase
        .from("fair_events")
        .select("id, action, detail, created_at")
        .eq("fair_id", data.id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    const failure = tasks.error ?? packing.error ?? events.error;
    if (failure) return fail(failure, "Não foi possível carregar a feira.");

    const r = row as Record<string, unknown>;
    return {
      ok: true,
      fair: {
        id: r["id"] as string,
        name: r["name"] as string,
        edition: r["edition"] as string | null,
        seriesName:
          one(r["fair_series"] as { name: string } | { name: string }[] | null)?.name ?? null,
        kind: r["kind"] as FairKind,
        organizer: r["organizer"] as string | null,
        contact: r["contact"] as string | null,
        signupUrl: r["signup_url"] as string | null,
        venueName: r["venue_name"] as string | null,
        address: r["address"] as string | null,
        startsOn: r["starts_on"] as string | null,
        endsOn: r["ends_on"] as string | null,
        applicationDue: r["application_due"] as string | null,
        setupOn: r["setup_on"] as string | null,
        teardownOn: r["teardown_on"] as string | null,
        responsibleId: r["responsible_id"] as string | null,
        standSize: r["stand_size"] as string | null,
        power: r["power"] as string | null,
        accessNotes: r["access_notes"] as string | null,
        rules: r["rules"] as string | null,
        notes: r["notes"] as string | null,
        finalNotes: r["final_notes"] as string | null,
        status: r["status"] as FairStatus,
        cancelReason: r["cancel_reason"] as string | null,
        balanceClosedAt: r["balance_closed_at"] as string | null,
        archived: Boolean(r["archived"]),
        version: r["version"] as number,
        tasks: ((tasks.data ?? []) as Record<string, unknown>[]).map((item): FairTask => ({
          id: item["id"] as string,
          title: item["title"] as string,
          assigneeId: item["assignee_id"] as string | null,
          dueDate: item["due_date"] as string | null,
          done: item["done_at"] !== null,
        })),
        budget: budget.error
          ? null
          : ((budget.data ?? []) as Record<string, unknown>[]).map((item): BudgetItem => ({
              id: item["id"] as string,
              category: item["category"] as string,
              description: item["description"] as string | null,
              amountCents: item["amount_cents"] === null ? null : num(item["amount_cents"]),
            })),
        packing: ((packing.data ?? []) as Record<string, unknown>[]).map((item): PackingItem => ({
          id: item["id"] as string,
          stockItemId: item["stock_item_id"] as string,
          name: item["name"] as string,
          unit: item["unit"] as string,
          variantId: item["variant_id"] as string | null,
          planned: num(item["planned_quantity"]),
          atFair: num(item["at_fair"]),
          carried: num(item["carried"]),
          reinforced: num(item["reinforced"]),
          sold: num(item["sold"]),
          customerReturns: num(item["customer_returns"]),
          returned: num(item["returned"]),
          lost: num(item["lost"]),
          isCarried: Boolean(item["is_carried"]),
          isReserved: Boolean(item["is_reserved"]),
        })),
        events: ((events.data ?? []) as Record<string, unknown>[]).map((item): FairEventRow => ({
          id: item["id"] as number,
          action: item["action"] as string,
          detail: item["detail"] as string | null,
          createdAt: item["created_at"] as string,
        })),
      },
    };
  });

export const getFairBalance = createServerFn({ method: "GET" })
  .validator(fairIdSchema)
  .handler(async ({ data }): Promise<Result<{ balance: FairBalance }>> => {
    const caller = await requireActionServer("fairs.view");
    if (!caller) return denied;
    const { data: balance, error } = await caller.supabase.rpc("fair_balance", { p_fair: data.id });
    if (error) return fail(error, "Não foi possível calcular o balanço.");
    return { ok: true, balance: balance as FairBalance };
  });

/** Sales and orders attached to the edition (latest 50 of each). */
export const getFairActivity = createServerFn({ method: "GET" })
  .validator(fairIdSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{
        sales: {
          id: string;
          number: string;
          saleDate: string;
          totalCents: number;
          status: string;
          fromOrder: boolean;
        }[];
        orders: { id: string; number: string; status: string; customerName: string | null }[];
      }>
    > => {
      const caller = await requireActionServer("fairs.view");
      if (!caller) return denied;

      const [sales, orders] = await Promise.all([
        caller.supabase
          .from("sales")
          .select("id, number, sale_date, total_cents, status, order_id")
          .eq("fair_id", data.id)
          .order("created_at", { ascending: false })
          .limit(50),
        caller.supabase
          .from("orders")
          .select("id, number, status, customers(name)")
          .eq("fair_id", data.id)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);

      return {
        ok: true,
        sales: (sales.data ?? []).map((row) => ({
          id: row.id as string,
          number: row.number as string,
          saleDate: row.sale_date as string,
          totalCents: num(row.total_cents),
          status: row.status as string,
          fromOrder: row.order_id !== null,
        })),
        orders: ((orders.data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
          id: row["id"] as string,
          number: row["number"] as string,
          status: row["status"] as string,
          customerName:
            one(row["customers"] as { name: string } | { name: string }[] | null)?.name ?? null,
        })),
      };
    },
  );

export const saveFair = createServerFn({ method: "POST" })
  .validator(saveFairSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(data.id ? "fairs.update" : "fairs.create");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("save_fair", {
      p_id: data.id ?? null,
      p_version: data.version ?? null,
      p_name: data.name,
      p_edition: data.edition ?? null,
      p_series: data.series ?? null,
      p_kind: data.kind,
      p_organizer: data.organizer ?? null,
      p_contact: data.contact ?? null,
      p_signup: data.signupUrl ?? null,
      p_venue: data.venueName ?? null,
      p_address: data.address ?? null,
      p_starts: data.startsOn,
      p_ends: data.endsOn,
      p_application: data.applicationDue,
      p_setup: data.setupOn,
      p_teardown: data.teardownOn,
      p_responsible: data.responsibleId,
      p_stand: data.standSize ?? null,
      p_power: data.power ?? null,
      p_access: data.accessNotes ?? null,
      p_rules: data.rules ?? null,
      p_notes: data.notes ?? null,
      p_final_notes: data.finalNotes ?? null,
    });
    if (error) return fail(error, "Não foi possível guardar a feira.");
    return { ok: true, id: id as string };
  });

export const setFairStatus = createServerFn({ method: "POST" })
  .validator(setStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(
      data.status === FairStatus.Cancelled ? "fairs.delete" : "fairs.update",
    );
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_fair_status", {
      p_fair: data.id,
      p_status: data.status,
      p_reason: data.reason ?? null,
      p_version: data.version ?? null,
    });
    if (error) return fail(error, "Não foi possível alterar o estado.");
    return { ok: true };
  });

export const closeFairBalance = createServerFn({ method: "POST" })
  .validator(fairIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("close_fair_balance", { p_fair: data.id });
    if (error) return fail(error, "Não foi possível concluir o balanço.");
    return { ok: true };
  });

export const archiveFair = createServerFn({ method: "POST" })
  .validator(fairIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.delete");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("archive_fair", { p_fair: data.id });
    if (error) return fail(error, "Não foi possível arquivar a feira.");
    return { ok: true };
  });

export const unarchiveFair = createServerFn({ method: "POST" })
  .validator(fairIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.delete");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("unarchive_fair", { p_fair: data.id });
    if (error) return fail(error, "Não foi possível repor a feira.");
    return { ok: true };
  });

export const deleteFair = createServerFn({ method: "POST" })
  .validator(fairIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.delete");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("delete_fair", { p_fair: data.id });
    if (error) return fail(error, "Não foi possível eliminar a feira.");
    return { ok: true };
  });

export const duplicateFair = createServerFn({ method: "POST" })
  .validator(duplicateSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("fairs.create");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("duplicate_fair", {
      p_fair: data.id,
      p_edition: data.edition ?? null,
      p_starts: data.startsOn,
      p_ends: data.endsOn,
    });
    if (error) return fail(error, "Não foi possível duplicar a edição.");
    return { ok: true, id: id as string };
  });

export const addFairTask = createServerFn({ method: "POST" })
  .validator(taskSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("add_fair_task", {
      p_fair: data.fairId,
      p_title: data.title,
      p_assignee: data.assigneeId,
      p_due: data.dueDate,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const setFairTaskDone = createServerFn({ method: "POST" })
  .validator(taskDoneSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_fair_task_done", {
      p_task: data.taskId,
      p_done: data.done,
    });
    if (error) return fail(error);
    return { ok: true };
  });

export const deleteFairTask = createServerFn({ method: "POST" })
  .validator(taskIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("delete_fair_task", { p_task: data.taskId });
    if (error) return fail(error);
    return { ok: true };
  });

export const saveFairBudgetItem = createServerFn({ method: "POST" })
  .validator(budgetSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["fairs.update", "costs.manage"]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("save_fair_budget_item", {
      p_fair: data.fairId,
      p_id: data.id ?? null,
      p_category: data.category,
      p_description: data.description ?? null,
      p_amount: data.amountCents,
    });
    if (error) return fail(error, "Não foi possível guardar o custo previsto.");
    return { ok: true };
  });

export const deleteFairBudgetItem = createServerFn({ method: "POST" })
  .validator(budgetIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["fairs.update", "costs.manage"]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("delete_fair_budget_item", { p_id: data.id });
    if (error) return fail(error);
    return { ok: true };
  });

export const saveFairPackingItem = createServerFn({ method: "POST" })
  .validator(packingSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("save_fair_packing_item", {
      p_fair: data.fairId,
      p_stock_item: data.stockItemId,
      p_planned: data.planned,
    });
    if (error) return fail(error, "Não foi possível guardar o artigo.");
    return { ok: true };
  });

export const removeFairPackingItem = createServerFn({ method: "POST" })
  .validator(packingIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("fairs.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("remove_fair_packing_item", {
      p_pack: data.packId,
    });
    if (error) return fail(error);
    return { ok: true };
  });

/** Stock items (products, packaging, materials) that can go on the packing list. */
export const searchStockForFair = createServerFn({ method: "GET" })
  .validator(stockSearchSchema)
  .handler(
    async ({ data }): Promise<Result<{ items: { id: string; name: string; unit: string }[] }>> => {
      const caller = await requireActionServer(["fairs.update", "stock.view"]);
      if (!caller) return denied;
      let query = caller.supabase
        .from("stock_items")
        .select("id, name, unit")
        .eq("status", "active")
        .order("name")
        .limit(20);
      const search = cleanSearch(data.search);
      if (search) query = query.ilike("name", `%${search}%`);
      const { data: rows, error } = await query;
      if (error) return fail(error);
      return {
        ok: true,
        items: (rows ?? []).map((row) => ({
          id: row.id as string,
          name: row.name as string,
          unit: row.unit as string,
        })),
      };
    },
  );

export type ReserveResult =
  { reserved: number } | { conflicts: { name: string; planned: number; available: number }[] };

export const reserveFairStock = createServerFn({ method: "POST" })
  .validator(reserveSchema)
  .handler(async ({ data }): Promise<Result<{ outcome: ReserveResult }>> => {
    const caller = await requireActionServer(["stock.adjust", "fairs.view"]);
    if (!caller) return denied;
    const { data: result, error } = await caller.supabase.rpc("fair_reserve", {
      p_fair: data.fairId,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível reservar o stock.");
    const raw = result as { ok: boolean; reserved?: number; conflicts?: Record<string, unknown>[] };
    if (raw.ok) return { ok: true, outcome: { reserved: num(raw.reserved) } };
    return {
      ok: true,
      outcome: {
        conflicts: (raw.conflicts ?? []).map((item) => ({
          name: item["name"] as string,
          planned: num(item["planned"]),
          available: num(item["available"]),
        })),
      },
    };
  });

export const carryFairStock = createServerFn({ method: "POST" })
  .validator(carrySchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["stock.adjust", "fairs.view"]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("fair_carry", {
      p_fair: data.fairId,
      p_items: data.items,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível confirmar o que foi levado.");
    return { ok: true };
  });

export const reinforceFairStock = createServerFn({ method: "POST" })
  .validator(reinforceSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["stock.adjust", "fairs.view"]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("fair_reinforce", {
      p_fair: data.fairId,
      p_pack: data.packId,
      p_qty: data.quantity,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registar o reforço.");
    return { ok: true };
  });

export const returnFairStock = createServerFn({ method: "POST" })
  .validator(returnSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["stock.adjust", "fairs.view"]);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("fair_return", {
      p_fair: data.fairId,
      p_items: data.items,
      p_note: data.note ?? null,
      p_idem: data.idempotencyKey,
    });
    if (error) return fail(error, "Não foi possível registar o regresso.");
    return { ok: true };
  });

/** Items on the stand that can be sold (what the edition really has). */
export const searchFairVariants = createServerFn({ method: "GET" })
  .validator(fairVariantsSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{
        variants: {
          id: string;
          sku: string;
          productName: string;
          label: string;
          priceCents: number;
          available: number;
        }[];
      }>
    > => {
      const caller = await requireActionServer("sales.create");
      if (!caller) return denied;
      const { data: rows, error } = await caller.supabase.rpc("search_fair_variants", {
        p_fair: data.fairId,
        p_search: data.search ?? "",
      });
      if (error) return fail(error, "Não foi possível pesquisar os artigos.");
      return {
        ok: true,
        variants: ((rows ?? []) as Record<string, unknown>[]).map((row) => ({
          id: row["id"] as string,
          sku: row["sku"] as string,
          productName: row["product_name"] as string,
          label: row["label"] as string,
          priceCents: num(row["price_cents"]),
          available: num(row["available"]),
        })),
      };
    },
  );

export const setOrderFair = createServerFn({ method: "POST" })
  .validator(orderFairSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_order_fair", {
      p_order: data.orderId,
      p_fair: data.fairId,
    });
    if (error) return fail(error, "Não foi possível associar a encomenda à feira.");
    return { ok: true };
  });
