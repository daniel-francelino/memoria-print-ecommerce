import { createServerFn } from "@tanstack/react-start";

import { requireApprovedServer } from "@/lib/auth/server-guards";
import { denied, fail, type Result } from "@/lib/server-utils";

import type { Attention, Pipeline, StartSteps, Week, WeekItem, WeekKind } from "./types";

/**
 * The dashboard only reads. Each function returns counters or a short list computed in the database,
 * which leaves out whatever the caller has no action for: a missing key is "no access", never zero.
 */

const ERROR = "Não foi possível carregar este bloco.";
const optNum = (value: unknown) => (typeof value === "number" ? value : undefined);

export const getAttention = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ attention: Attention }>> => {
    const caller = await requireApprovedServer();
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("dashboard_attention");
    if (error) return fail(error, ERROR);
    const row = (data ?? {}) as Record<string, unknown>;
    const attention: Attention = { generatedAt: String(row["generated_at"] ?? "") };
    const set = (key: keyof Omit<Attention, "generatedAt">, column: string) => {
      const value = optNum(row[column]);
      if (value !== undefined) attention[key] = value;
    };
    set("ordersOverdue", "orders_overdue");
    set("ordersBlocked", "orders_blocked");
    set("ordersApproval", "orders_approval");
    set("ordersStale", "orders_stale");
    set("receivablesOverdue", "receivables_overdue");
    set("refundsPending", "refunds_pending");
    set("stockLow", "stock_low");
    set("stockEmpty", "stock_empty");
    set("fairsBalance", "fairs_balance");
    set("fairsPacking", "fairs_packing");
    set("expensesStale", "expenses_stale");
    set("purchaseNeeds", "purchase_needs");
    set("purchasesLate", "purchases_late");
    return { ok: true, attention };
  },
);

export const getWeek = createServerFn({ method: "GET" })
  .validator((input: { to: string }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.to)) throw new Error("invalid_date");
    return input;
  })
  .handler(async ({ data }): Promise<Result<{ week: Week }>> => {
    const caller = await requireApprovedServer();
    if (!caller) return denied;
    const { data: raw, error } = await caller.supabase.rpc("dashboard_week", {
      p_to: data.to,
      p_limit: 15,
    });
    if (error) return fail(error, ERROR);
    const body = raw as { items: Record<string, unknown>[]; total: number; generated_at: string };
    const items: WeekItem[] = (body.items ?? []).map((row) => ({
      kind: row["kind"] as WeekKind,
      refId: row["ref_id"] as string,
      title: row["title"] as string,
      subtitle: (row["subtitle"] as string | null) ?? null,
      onDate: row["on_date"] as string,
      overdue: Boolean(row["overdue"]),
      link: row["link"] as string,
    }));
    return {
      ok: true,
      week: { items, total: Number(body.total ?? 0), generatedAt: body.generated_at },
    };
  });

export const getPipeline = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ pipeline: Pipeline }>> => {
    const caller = await requireApprovedServer();
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("dashboard_pipeline");
    if (error) return fail(error, ERROR);
    const row = (data ?? {}) as Record<string, unknown>;
    const pipeline: Pipeline = {};
    if (row["orders"]) pipeline.orders = row["orders"] as NonNullable<Pipeline["orders"]>;
    if ("fair" in row) {
      const fair = row["fair"] as Record<string, unknown> | null;
      pipeline.fair = fair
        ? {
            id: fair["id"] as string,
            name: fair["name"] as string,
            edition: (fair["edition"] as string | null) ?? null,
            venueName: (fair["venue_name"] as string | null) ?? null,
            startsOn: fair["starts_on"] as string,
            endsOn: (fair["ends_on"] as string | null) ?? null,
            ongoing: Boolean(fair["ongoing"]),
          }
        : null;
    }
    return { ok: true, pipeline };
  },
);

export const getStartSteps = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ steps: StartSteps }>> => {
    const caller = await requireApprovedServer();
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("dashboard_start");
    if (error) return fail(error, ERROR);
    return { ok: true, steps: (data ?? {}) as StartSteps };
  },
);
