import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/auth/server-guards";
import { denied, fail, rangeOf, type Page, type Result } from "@/lib/server-utils";

import { checkSiteSettings } from "./checks";
import { listReleasesSchema, publishSchema, revertSchema, saveSettingSchema } from "./schemas";
import {
  SETTING_KEYS,
  type SettingKey,
  type SiteOverview,
  type SiteRelease,
  type SiteSettingsRecords,
} from "./types";

const num = (value: unknown) => Number(value ?? 0);

/** `settings.contacts` → `contacts`, dropping anything this version does not know. */
const toSettingKeys = (changed: unknown): SettingKey[] =>
  ((changed ?? []) as string[])
    .map((item) => item.replace(/^settings\./, ""))
    .filter((key): key is SettingKey => (SETTING_KEYS as readonly string[]).includes(key));

const loadSettings = async (caller: Caller) => {
  const { data, error } = await caller.supabase
    .from("site_settings")
    .select("key, value, version, updated_at");
  if (error) return { error };
  const records = Object.fromEntries(
    (data ?? []).map((row) => [
      row.key as string,
      {
        key: row.key as SettingKey,
        value: row.value,
        version: num(row.version),
        updatedAt: row.updated_at as string,
      },
    ]),
  ) as SiteSettingsRecords;
  return { records };
};

const settingsValues = (records: SiteSettingsRecords) =>
  Object.fromEntries(Object.values(records).map((record) => [record.key, record.value]));

/** State of the Site space: latest release, what changed since, and what to fix before publishing. */
export const getSiteOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ overview: SiteOverview }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const [overview, settings] = await Promise.all([
      caller.supabase.rpc("site_overview"),
      loadSettings(caller),
    ]);
    if (overview.error) return fail(overview.error, "Não foi possível carregar o estado do site.");
    if ("error" in settings) return fail(settings.error, "Não foi possível carregar o site.");

    const row = ((overview.data ?? []) as Record<string, unknown>[])[0];
    if (!row) return { ok: false, message: "Não foi possível carregar o estado do site." };

    return {
      ok: true,
      overview: {
        latest: row["release_id"]
          ? {
              id: row["release_id"] as string,
              number: num(row["release_number"]),
              publishedAt: row["published_at"] as string,
              publishedByName: (row["published_by_name"] as string | null) ?? null,
              note: (row["note"] as string | null) ?? null,
            }
          : null,
        releasesCount: num(row["releases_count"]),
        draftHash: row["draft_hash"] as string,
        pendingChanges: toSettingKeys(row["pending_changes"]),
        issues: checkSiteSettings(settingsValues(settings.records)),
      },
    };
  },
);

/** The working copy of every settings group, with the versions needed to save them. */
export const getSiteSettings = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ settings: SiteSettingsRecords }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const result = await loadSettings(caller);
    if ("error" in result) return fail(result.error, "Não foi possível carregar as configurações.");
    if (SETTING_KEYS.some((key) => !result.records[key])) {
      return {
        ok: false,
        message: "As configurações do site não estão completas na base de dados.",
      };
    }
    return { ok: true, settings: result.records };
  },
);

export const saveSiteSetting = createServerFn({ method: "POST" })
  .validator(saveSettingSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.settings");
    if (!caller) return denied;

    const { data: version, error } = await caller.supabase.rpc("site_save_setting", {
      p_key: data.key,
      p_value: data.value,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar as alterações.");
    return { ok: true, version: num(version) };
  });

/**
 * Publishes the working copy. Checks again on the server (errors block) and only goes ahead if
 * the working copy is still the one the person reviewed.
 */
export const publishSite = createServerFn({ method: "POST" })
  .validator(publishSchema)
  .handler(async ({ data }): Promise<Result<{ number: number }>> => {
    const caller = await requireActionServer("site.publish");
    if (!caller) return denied;

    const settings = await loadSettings(caller);
    if ("error" in settings) return fail(settings.error, "Não foi possível publicar.");
    const errors = checkSiteSettings(settingsValues(settings.records)).filter(
      (issue) => issue.level === "error",
    );
    if (errors.length > 0) {
      return { ok: false, message: "Há itens por corrigir antes de publicar." };
    }

    const { data: number, error } = await caller.supabase.rpc("site_publish", {
      p_draft_hash: data.draftHash,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível publicar.");
    return { ok: true, number: num(number) };
  });

export const listSiteReleases = createServerFn({ method: "GET" })
  .validator(listReleasesSchema)
  .handler(async ({ data }): Promise<Result<Page<SiteRelease>>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const [from] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("site_releases_list", {
      p_limit: data.pageSize,
      p_offset: from,
    });
    if (error) return fail(error, "Não foi possível carregar as publicações.");

    const list = (rows ?? []) as Record<string, unknown>[];
    return {
      ok: true,
      total: num(list[0]?.["total"]),
      rows: list.map((row) => ({
        id: row["id"] as string,
        number: num(row["number"]),
        changed: toSettingKeys(row["changed"]),
        note: (row["note"] as string | null) ?? null,
        publishedAt: row["published_at"] as string,
        publishedByName: (row["published_by_name"] as string | null) ?? null,
        sourceNumber:
          row["source_number"] === null || row["source_number"] === undefined
            ? null
            : num(row["source_number"]),
      })),
    };
  });

/** Publishes an earlier release again (as a new one) and brings the working copy back to it. */
export const revertSiteRelease = createServerFn({ method: "POST" })
  .validator(revertSchema)
  .handler(async ({ data }): Promise<Result<{ number: number }>> => {
    const caller = await requireActionServer("site.publish");
    if (!caller) return denied;

    const { data: number, error } = await caller.supabase.rpc("site_revert", {
      p_release: data.releaseId,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível reverter.");
    return { ok: true, number: num(number) };
  });
