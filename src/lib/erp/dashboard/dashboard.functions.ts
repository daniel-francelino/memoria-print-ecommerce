import { createServerFn } from "@tanstack/react-start";

import { requireApprovedServer } from "@/lib/shared/auth/server-guards";
import { z } from "zod";

import { denied, fail, parseOutput, valueOf, type Result } from "@/lib/shared/server-utils";

import { PipelineStatus, WeekKind, type Attention, type Pipeline, type Week } from "./types";

/**
 * The dashboard only reads. Each function returns counters or a short list computed in the database,
 * which leaves out whatever the caller has no action for: a missing key is "no access", never zero.
 */

const ERROR = "Não foi possível carregar este bloco.";

const weekSchema = z.object({
  items: z
    .array(
      z.object({
        kind: valueOf(WeekKind),
        ref_id: z.string(),
        title: z.string(),
        subtitle: z.string().nullish(),
        on_date: z.string(),
        overdue: z.boolean().nullish(),
        link: z.string(),
      }),
    )
    .default([]),
  total: z.coerce.number().default(0),
  generated_at: z.string(),
});

const pipelineSchema = z.object({
  orders: z.record(valueOf(PipelineStatus), z.number()).optional(),
  fair: z
    .object({
      id: z.string(),
      name: z.string(),
      edition: z.string().nullish(),
      venue_name: z.string().nullish(),
      starts_on: z.string(),
      ends_on: z.string().nullish(),
      ongoing: z.boolean().nullish(),
    })
    .nullable()
    .optional(),
});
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
    const parsed = parseOutput(weekSchema, raw, ERROR);
    if (!parsed.ok) return parsed;
    const body = parsed.value;
    return {
      ok: true,
      week: {
        items: body.items.map((row) => ({
          kind: row.kind,
          refId: row.ref_id,
          title: row.title,
          subtitle: row.subtitle ?? null,
          onDate: row.on_date,
          overdue: Boolean(row.overdue),
          link: row.link,
        })),
        total: body.total,
        generatedAt: body.generated_at,
      },
    };
  });

export const getPipeline = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ pipeline: Pipeline }>> => {
    const caller = await requireApprovedServer();
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("dashboard_pipeline");
    if (error) return fail(error, ERROR);
    const parsed = parseOutput(pipelineSchema, data ?? {}, ERROR);
    if (!parsed.ok) return parsed;
    const row = parsed.value;
    const pipeline: Pipeline = {};
    if (row.orders) pipeline.orders = row.orders;
    if (row.fair !== undefined) {
      pipeline.fair = row.fair
        ? {
            id: row.fair.id,
            name: row.fair.name,
            edition: row.fair.edition ?? null,
            venueName: row.fair.venue_name ?? null,
            startsOn: row.fair.starts_on,
            endsOn: row.fair.ends_on ?? null,
            ongoing: Boolean(row.fair.ongoing),
          }
        : null;
    }
    return { ok: true, pipeline };
  },
);
