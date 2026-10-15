import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { notFound, denied, fail, parseOutput, type Result } from "@/lib/shared/server-utils";

import type { CalendarEntry, CalendarEvent, CalendarPeriod, EventKind } from "./types";
import { EventStatus } from "./types";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");
const time = z.string().regex(/^\d{2}:\d{2}$/, "Use uma hora válida.");

const rangeSchema = z.object({ from: date, to: date });

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(max, `Use no máximo ${max} caracteres.`).optional(),
  );

export const entryFormSchema = z
  .object({
    title: z.string().trim().min(1, "Indique o título.").max(120, "Use no máximo 120 caracteres."),
    description: optionalText(1000),
    startsOn: date,
    endsOn: date.nullable(),
    startTime: time.nullable(),
    endTime: time.nullable(),
    visibility: z.enum(["personal", "team"]),
    assigneeId: id.nullable(),
    remindDays: z.number().int().min(0).max(30).nullable(),
  })
  .refine((v) => v.endsOn === null || v.endsOn >= v.startsOn, {
    message: "O fim não pode ser anterior ao início.",
    path: ["endsOn"],
  })
  .refine((v) => v.endTime === null || v.startTime !== null, {
    message: "Indique primeiro a hora de início.",
    path: ["endTime"],
  })
  .refine(
    (v) =>
      v.endTime === null ||
      v.startTime === null ||
      (v.endsOn !== null && v.endsOn > v.startsOn) ||
      v.endTime > v.startTime,
    { message: "A hora de fim precisa ser posterior à de início.", path: ["endTime"] },
  );

export const saveEntrySchema = z.object({ id: id.optional(), entry: entryFormSchema });
export const entryStatusSchema = z.object({
  id,
  status: z.enum([EventStatus.Planned, EventStatus.Done, EventStatus.Cancelled]),
});

/**
 * An order shows up twice on the same day when its delivery and an installment fall together, both
 * titled with the order number. The title says which one is which.
 */
const titleOf = (row: Record<string, unknown>) => {
  const title = row["title"] as string;
  if (row["kind"] === "order_due") return `Entrega · ${title}`;
  if (row["kind"] === "installment") return `Pagamento · ${title}`;
  return title;
};

const toEvent = (row: Record<string, unknown>): CalendarEvent => ({
  id: `${row["kind"]}:${row["ref"]}`,
  kind: row["kind"] as EventKind,
  title: titleOf(row),
  subtitle: (row["subtitle"] as string | null) ?? null,
  startsOn: row["starts_on"] as string,
  endsOn: (row["ends_on"] as string | null) ?? null,
  startTime: (row["start_time"] as string | null)?.slice(0, 5) ?? null,
  endTime: (row["end_time"] as string | null)?.slice(0, 5) ?? null,
  status: row["status"] as EventStatus,
  overdue: Boolean(row["overdue"]),
  link: (row["link"] as string | null) ?? null,
  owner: (row["owner"] as string | null) ?? null,
  visibility: (row["visibility"] as CalendarEvent["visibility"]) ?? null,
});

/** Everything the person may see between two dates (needs `calendar.view`; each source needs its own action). */
export const getCalendarEvents = createServerFn({ method: "GET" })
  .validator(rangeSchema)
  .handler(async ({ data }): Promise<Result<{ period: CalendarPeriod }>> => {
    const caller = await requireActionServer("calendar.view");
    if (!caller) return denied;
    const { data: raw, error } = await caller.supabase.rpc("calendar_events", {
      p_from: data.from,
      p_to: data.to,
    });
    if (error) return fail(error, "Não foi possível carregar o calendário.");
    const parsed = parseOutput(
      z.object({
        items: z.array(z.record(z.unknown())).default([]),
        total: z.coerce.number().default(0),
        truncated: z.boolean().nullish(),
        generated_at: z.string(),
      }),
      raw,
      "Não foi possível carregar o calendário.",
    );
    if (!parsed.ok) return parsed;
    const body = parsed.value;
    return {
      ok: true,
      period: {
        events: body.items.map(toEvent),
        total: body.total,
        truncated: Boolean(body.truncated),
        generatedAt: body.generated_at,
      },
    };
  });

/** One free appointment, to edit it. */
export const getCalendarEntry = createServerFn({ method: "GET" })
  .validator(z.object({ id }))
  .handler(async ({ data }): Promise<Result<{ entry: CalendarEntry }>> => {
    const caller = await requireActionServer("calendar.view");
    if (!caller) return denied;
    const { data: row, error } = await caller.supabase
      .from("calendar_entries")
      .select(
        "id, title, description, starts_on, ends_on, start_time, end_time, visibility, assignee_id, remind_days",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar o compromisso.");
    if (!row) return notFound("Compromisso não encontrado.");
    return {
      ok: true,
      entry: {
        id: row.id,
        title: row.title,
        description: row.description ?? null,
        startsOn: row.starts_on,
        endsOn: row.ends_on ?? null,
        startTime: row.start_time?.slice(0, 5) ?? null,
        endTime: row.end_time?.slice(0, 5) ?? null,
        visibility: row.visibility as "personal" | "team",
        assigneeId: row.assignee_id ?? null,
        remindDays: row.remind_days === null ? null : Number(row.remind_days),
      },
    };
  });

export const saveCalendarEntry = createServerFn({ method: "POST" })
  .validator(saveEntrySchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("calendar.manage");
    if (!caller) return denied;
    const entry = data.entry;
    const { data: saved, error } = await caller.supabase.rpc("save_calendar_entry", {
      p_id: data.id ?? null,
      p_title: entry.title,
      p_description: entry.description ?? null,
      p_starts_on: entry.startsOn,
      p_ends_on: entry.endsOn,
      p_start_time: entry.startTime,
      p_end_time: entry.endTime,
      p_visibility: entry.visibility,
      p_assignee: entry.assigneeId,
      p_remind_days: entry.remindDays,
    });
    if (error) return fail(error, "Não foi possível salvar o compromisso.");
    return { ok: true, id: saved };
  });

export const setCalendarEntryStatus = createServerFn({ method: "POST" })
  .validator(entryStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("calendar.manage");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("set_calendar_entry_status", {
      p_id: data.id,
      p_status: data.status,
    });
    if (error) return fail(error, "Não foi possível alterar o compromisso.");
    return { ok: true };
  });

export const listCalendarAssignees = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ people: { id: string; name: string }[] }>> => {
    const caller = await requireActionServer("calendar.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("calendar_assignees");
    if (error) return fail(error, "Não foi possível carregar as pessoas.");
    return {
      ok: true,
      people: ((data ?? []) as { id: string; name: string }[]).map((row) => ({
        id: row.id,
        name: row.name,
      })),
    };
  },
);
