import { createServerFn } from "@tanstack/react-start";

import { requireApprovedServer } from "@/lib/shared/auth/server-guards";

import {
  listNotificationsSchema,
  markReadSchema,
  savePreferencesSchema,
  snoozeSchema,
} from "./schemas";
import type {
  NotificationItem,
  NotificationPage,
  NotificationPreference,
  NotificationSeverity,
  NotificationSummary,
} from "./types";
import { NotificationFilter } from "@/lib/shared/notifications/types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const COLUMNS = "id, kind, title, body, link, severity, status, read_at, snoozed_until, created_at";
const DAY_MS = 24 * 60 * 60 * 1000;
const notAllowed = { ok: false, message: "Sem permissões para esta ação." } as const;

const toItem = (row: Record<string, unknown>): NotificationItem => ({
  id: row["id"] as string,
  kind: row["kind"] as string,
  title: row["title"] as string,
  body: row["body"] as string | null,
  link: row["link"] as string | null,
  severity: row["severity"] as NotificationSeverity,
  status: row["status"] as "active" | "resolved",
  readAt: row["read_at"] as string | null,
  snoozedUntil: row["snoozed_until"] as string | null,
  createdAt: row["created_at"] as string,
});

/** PostgREST filter: not snoozed, or the snooze has already ended. */
const notSnoozed = (nowIso: string) => `snoozed_until.is.null,snoozed_until.lte.${nowIso}`;

/** Unread count plus the latest notifications for the bell panel. */
export const getNotificationSummary = createServerFn({ method: "GET" }).handler(
  async (): Promise<NotificationSummary> => {
    const caller = await requireApprovedServer();
    if (!caller) return { unread: 0, items: [] };

    const nowIso = new Date().toISOString();
    const [unread, latest] = await Promise.all([
      caller.supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .is("read_at", null)
        .or(notSnoozed(nowIso)),
      caller.supabase
        .from("notifications")
        .select(COLUMNS)
        .eq("status", "active")
        .or(notSnoozed(nowIso))
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    return {
      unread: unread.count ?? 0,
      items: (latest.data ?? []).map(toItem),
    };
  },
);

export const listNotifications = createServerFn({ method: "GET" })
  .validator(listNotificationsSchema)
  .handler(async ({ data }): Promise<Result<NotificationPage>> => {
    const caller = await requireApprovedServer();
    if (!caller) return notAllowed;

    const nowIso = new Date().toISOString();
    let query = caller.supabase
      .from("notifications")
      .select(COLUMNS, { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(data.limit);

    if (data.filter === NotificationFilter.Unread) {
      query = query.eq("status", "active").is("read_at", null).or(notSnoozed(nowIso));
    } else if (data.filter === NotificationFilter.Snoozed) {
      query = query.gt("snoozed_until", nowIso);
    }
    if (data.kind) query = query.eq("kind", data.kind);

    const { data: rows, count, error } = await query;
    if (error) return { ok: false, message: "Não foi possível carregar as notificações." };
    return { ok: true, items: (rows ?? []).map(toItem), total: count ?? 0 };
  });

export const markRead = createServerFn({ method: "POST" })
  .validator(markReadSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireApprovedServer();
    if (!caller) return notAllowed;

    const { error } = await caller.supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .in("id", data.ids)
      .is("read_at", null);

    if (error) return { ok: false, message: "Não foi possível marcar como lida." };
    return { ok: true };
  });

export const markAllRead = createServerFn({ method: "POST" }).handler(async (): Promise<Result> => {
  const caller = await requireApprovedServer();
  if (!caller) return notAllowed;

  const nowIso = new Date().toISOString();
  const { error } = await caller.supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("status", "active")
    .is("read_at", null)
    .or(notSnoozed(nowIso));

  if (error) return { ok: false, message: "Não foi possível marcar como lidas." };
  return { ok: true };
});

/** Hides the notification until tomorrow or next week; it then shows up as unread again. */
export const snoozeNotification = createServerFn({ method: "POST" })
  .validator(snoozeSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireApprovedServer();
    if (!caller) return notAllowed;

    const days = data.until === "tomorrow" ? 1 : 7;
    const { error } = await caller.supabase
      .from("notifications")
      .update({ snoozed_until: new Date(Date.now() + days * DAY_MS).toISOString(), read_at: null })
      .eq("id", data.id);

    if (error) return { ok: false, message: "Não foi possível adiar a notificação." };
    return { ok: true };
  });

/** Kinds the caller can receive (available and allowed by their role) with their settings. */
export const listPreferences = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ preferences: NotificationPreference[] }>> => {
    const caller = await requireApprovedServer();
    if (!caller) return notAllowed;

    const [kinds, prefs, actions] = await Promise.all([
      caller.supabase
        .from("notification_kinds")
        .select("kind, title, required_action, default_lead_days, schedulable")
        .eq("available", true)
        .order("kind"),
      caller.supabase.from("notification_preferences").select("kind, enabled, lead_days"),
      caller.supabase.rpc("my_actions"),
    ]);

    if (kinds.error || prefs.error) {
      return { ok: false, message: "Não foi possível carregar as preferências." };
    }

    const allowed = new Set((actions.data as string[] | null) ?? []);
    const byKind = new Map(prefs.data.map((pref) => [pref.kind as string, pref]));

    return {
      ok: true,
      preferences: kinds.data
        .filter((kind) => allowed.has(kind.required_action as string))
        .map((kind) => {
          const pref = byKind.get(kind.kind as string);
          return {
            kind: kind.kind as string,
            title: kind.title as string,
            schedulable: kind.schedulable as boolean,
            defaultLeadDays: kind.default_lead_days as number[] | null,
            enabled: (pref?.enabled as boolean | undefined) ?? true,
            leadDays: (pref?.lead_days as number[] | null | undefined) ?? null,
          };
        }),
    };
  },
);

export const savePreferences = createServerFn({ method: "POST" })
  .validator(savePreferencesSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireApprovedServer();
    if (!caller) return notAllowed;

    const rows = data.preferences.map((pref) => ({
      user_id: caller.userId,
      kind: pref.kind,
      enabled: pref.enabled,
      lead_days: pref.leadDays,
    }));

    const { error } = await caller.supabase
      .from("notification_preferences")
      .upsert(rows, { onConflict: "user_id,kind" });

    if (error) return { ok: false, message: "Não foi possível salvar as preferências." };
    return { ok: true };
  });
