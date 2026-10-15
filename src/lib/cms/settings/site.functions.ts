import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { denied, fail, rangeOf, type Page, type Result } from "@/lib/shared/server-utils";

import { checkSiteSettings, checkStructure } from "@/lib/cms/publishing/checks";
import { ensureSiteMedia, loadMediaStatus, mediaIssues } from "@/lib/cms/media/media.functions";
import { loadStructure, type Structure } from "@/lib/cms/pages/pages.functions";
import {
  cancelScheduleSchema,
  languagesSchema,
  listReleasesSchema,
  publishSchema,
  revertSchema,
  saveSettingSchema,
} from "@/lib/shared/content/schemas";
import {
  SETTING_KEYS,
  missingLabel,
  type ChangeKey,
  emptyLiveIds,
  type Language,
  type ListingKind,
  type LiveIds,
  type SettingKey,
  type SiteIssue,
  type SiteOverview,
  type SiteRelease,
  type SiteSettingsRecords,
} from "@/lib/shared/content/types";

const num = (value: unknown) => Number(value ?? 0);

/** `settings.contacts` → `contacts`, `showcase.products` → `showcase_products`; unknown ones are dropped. */
const toChangeKeys = (changed: unknown): ChangeKey[] =>
  ((changed ?? []) as string[]).flatMap((item): ChangeKey[] => {
    if (item === "showcase.collections") return ["showcase_collections"];
    if (item === "showcase.products") return ["showcase_products"];
    if (item === "pages") return ["pages"];
    if (item === "menus") return ["menus"];
    if (item === "layouts") return ["layouts"];
    if (item === "fairs") return ["fairs"];
    if (item === "redirects") return ["redirects"];
    const key = item.replace(/^settings\./, "");
    return (SETTING_KEYS as readonly string[]).includes(key) ? [key as SettingKey] : [];
  });

/** Issues of the showcase items that are on the site (missing fields, leaving, stale prices…). */
const loadShowcaseIssues = async (caller: Caller) => {
  const { data, error } = await caller.supabase.rpc("site_showcase_issues");
  if (error) return { error };
  return { issues: ((data ?? []) as Record<string, unknown>[]).map(toShowcaseIssue) };
};

const toShowcaseIssue = (row: Record<string, unknown>): SiteIssue => {
  const kind = row["kind"] as ListingKind;
  const name = row["name"] as string;
  const group: ChangeKey = kind === "collection" ? "showcase_collections" : "showcase_products";
  const item = { kind, id: row["id"] as string };
  const noun = kind === "collection" ? "A coleção" : "O produto";
  switch (row["code"]) {
    case "missing":
      return {
        level: "error",
        group,
        item,
        message: `${noun} «${name}» está incompleto na vitrine: falta ${((row["detail"] ?? []) as string[]).map(missingLabel).join(", ")}.`,
      };
    case "leaving":
      return {
        level: "warning",
        group,
        item,
        message: `${noun} «${name}» não está mais ativo no ERP e sai do site na próxima publicação.`,
      };
    case "collection_off_site":
      return {
        level: "warning",
        group,
        item,
        message: `O produto «${name}» está na vitrine mas a coleção dele não: aparece sem coleção.`,
      };
    default:
      return {
        level: "warning",
        group,
        item,
        message: `O preço de «${name}» mudou no ERP: publique para atualizar o preço no site.`,
      };
  }
};

export const loadSettings = async (caller: Caller) => {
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

/** Ids of the collections that are on the site (marked and active in the ERP). */
export const loadOnSiteCollections = async (caller: Caller) => {
  const { data, error } = await caller.supabase.rpc("site_showcase_collections");
  // A profile without access to the showcase simply has none to link to.
  if (error) return new Set<string>();
  return new Set(
    ((data ?? []) as { item: { id: string; published: boolean; status: string } }[])
      .filter((row) => row.item.published && row.item.status === "active")
      .map((row) => row.item.id),
  );
};

/** The checks of pages, menus and layouts, from the structure as loaded. */
export const structureIssues = (
  structure: Structure,
  languages: Language[],
  collections: Set<string>,
) =>
  checkStructure({
    pages: structure.pages,
    blocks: structure.blocks,
    menus: structure.menus,
    layouts: structure.layouts,
    languages,
    collections,
  });

/** Active languages of the working copy (Portuguese when the group cannot be read). */
const activeLanguages = (records: SiteSettingsRecords): Language[] => {
  const parsed = languagesSchema.safeParse(records.languages?.value);
  return parsed.success ? parsed.data.active : ["pt"];
};

const settingsValues = (records: SiteSettingsRecords) =>
  Object.fromEntries(Object.values(records).map((record) => [record.key, record.value]));

/** State of the Site space: latest release, what changed since, and what to fix before publishing. */
export const getSiteOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ overview: SiteOverview }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const [overview, settings, showcase, structure, media, schedule, onSite] = await Promise.all([
      caller.supabase.rpc("site_overview"),
      loadSettings(caller),
      loadShowcaseIssues(caller),
      loadStructure(caller),
      loadMediaStatus(caller, null),
      caller.supabase.rpc("site_schedule"),
      loadOnSiteCollections(caller),
    ]);
    if (overview.error) return fail(overview.error, "Não foi possível carregar o estado do site.");
    if (schedule.error) return fail(schedule.error, "Não foi possível carregar o estado do site.");
    if ("error" in settings) return fail(settings.error, "Não foi possível carregar o site.");
    if ("error" in showcase) return fail(showcase.error, "Não foi possível verificar a vitrine.");
    if ("error" in structure)
      return fail(structure.error, "Não foi possível verificar as páginas.");
    if ("error" in media) return fail(media.error, "Não foi possível verificar as imagens.");

    const row = ((overview.data ?? []) as Record<string, unknown>[])[0];
    if (!row) return { ok: false, message: "Não foi possível carregar o estado do site." };
    const scheduled = ((schedule.data ?? []) as Record<string, unknown>[])[0];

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
        pendingChanges: toChangeKeys(row["pending_changes"]),
        issues: [
          ...checkSiteSettings(settingsValues(settings.records)),
          ...structureIssues(structure, activeLanguages(settings.records), onSite),
          ...showcase.issues,
          ...(await mediaIssues(caller, media.rows)),
        ],
        pendingMedia: media.rows.filter((item) => !item.published).length,
        scheduled: scheduled
          ? {
              id: scheduled["id"] as string,
              number: num(scheduled["number"]),
              liveFrom: scheduled["live_from"] as string,
              note: (scheduled["note"] as string | null) ?? null,
            }
          : null,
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

    const [settings, showcase, structure, media, onSite] = await Promise.all([
      loadSettings(caller),
      loadShowcaseIssues(caller),
      loadStructure(caller),
      loadMediaStatus(caller, null),
      loadOnSiteCollections(caller),
    ]);
    if ("error" in settings) return fail(settings.error, "Não foi possível publicar.");
    if ("error" in showcase) return fail(showcase.error, "Não foi possível publicar.");
    if ("error" in structure) return fail(structure.error, "Não foi possível publicar.");
    if ("error" in media) return fail(media.error, "Não foi possível publicar.");
    const errors = [
      ...checkSiteSettings(settingsValues(settings.records)),
      ...structureIssues(structure, activeLanguages(settings.records), onSite),
      ...showcase.issues,
      ...(await mediaIssues(caller, media.rows)),
    ].filter((issue) => issue.level === "error");
    if (errors.length > 0) {
      return { ok: false, message: "Há itens por corrigir antes de publicar." };
    }

    // Images first: the database refuses a release whose images are not public.
    const copied = await ensureSiteMedia(caller, null);
    if (!copied.ok) return copied;

    const { data: number, error } = await caller.supabase.rpc("site_publish", {
      p_draft_hash: data.draftHash,
      p_note: data.note ?? null,
      p_live_from: data.liveFrom ?? null,
    });
    if (error) return fail(error, "Não foi possível publicar.");
    return { ok: true, number: num(number) };
  });

/** Cancels the scheduled release before its time; the working copy keeps the changes. */
export const cancelScheduledRelease = createServerFn({ method: "POST" })
  .validator(cancelScheduleSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.publish");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_cancel_schedule", {
      p_release: data.releaseId,
    });
    if (error) return fail(error, "Não foi possível cancelar o agendamento.");
    return { ok: true };
  });

export const listSiteReleases = createServerFn({ method: "GET" })
  .validator(listReleasesSchema)
  .handler(
    async ({ data }): Promise<Result<Page<SiteRelease> & { scheduledId: string | null }>> => {
      const caller = await requireActionServer("site.view");
      if (!caller) return denied;

      const [from] = rangeOf(data.page, data.pageSize);
      // The scheduled release is asked apart: it may sit on another page than the one shown.
      const [listed, schedule] = await Promise.all([
        caller.supabase.rpc("site_releases_list", { p_limit: data.pageSize, p_offset: from }),
        caller.supabase.rpc("site_schedule"),
      ]);
      const { data: rows, error } = listed;
      if (error) return fail(error, "Não foi possível carregar as publicações.");
      if (schedule.error) return fail(schedule.error, "Não foi possível carregar as publicações.");
      const scheduledRow = ((schedule.data ?? []) as Record<string, unknown>[])[0];

      const list = (rows ?? []) as Record<string, unknown>[];
      return {
        ok: true,
        total: num(list[0]?.["total"]),
        rows: list.map((row) => ({
          id: row["id"] as string,
          number: num(row["number"]),
          changed: toChangeKeys(row["changed"]),
          note: (row["note"] as string | null) ?? null,
          publishedAt: row["published_at"] as string,
          publishedByName: (row["published_by_name"] as string | null) ?? null,
          sourceNumber:
            row["source_number"] === null || row["source_number"] === undefined
              ? null
              : num(row["source_number"]),
          liveFrom: (row["live_from"] as string | null) ?? (row["published_at"] as string),
          cancelledAt: (row["cancelled_at"] as string | null) ?? null,
          isLive: Boolean(row["is_live"]),
        })),
        scheduledId: scheduledRow ? (scheduledRow["id"] as string) : null,
      };
    },
  );

/** Publishes an earlier release again (as a new one) and brings the working copy back to it. */
export const revertSiteRelease = createServerFn({ method: "POST" })
  .validator(revertSchema)
  .handler(async ({ data }): Promise<Result<{ number: number }>> => {
    const caller = await requireActionServer("site.publish");
    if (!caller) return denied;

    // The release may use images that were retired since: they are made public again first.
    const copied = await ensureSiteMedia(caller, data.releaseId);
    if (!copied.ok) return copied;

    const { data: number, error } = await caller.supabase.rpc("site_revert", {
      p_release: data.releaseId,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível reverter.");
    return { ok: true, number: num(number) };
  });

/**
 * The items in the release the site shows now, to tell «No ar» from «marked for the next
 * publication». Without the database function (not migrated yet) the answer is `null` and the
 * screens fall back to «marked».
 */
export const getLiveIds = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ live: LiveIds | null }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const { data, error } = await caller.supabase.rpc("site_live_ids");
    if (error) return { ok: true, live: null };

    const live = emptyLiveIds();
    for (const row of (data ?? []) as { kind: keyof LiveIds; id: string | null }[]) {
      if (row.id && row.kind in live) live[row.kind].push(row.id);
    }
    return { ok: true, live };
  },
);

/** How many groups of content differ from the latest release, cheap enough for every page header. */
export const getPendingSiteChanges = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ pending: number; neverPublished: boolean }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const { data, error } = await caller.supabase.rpc("site_overview");
    if (error) return fail(error, "Não foi possível carregar o estado do site.");
    const row = ((data ?? []) as Record<string, unknown>[])[0];
    return {
      ok: true,
      pending: toChangeKeys(row?.["pending_changes"]).length,
      neverPublished: !row?.["release_id"],
    };
  },
);

/** What is wrong with the pages, menus and layouts as saved (for the lists and the editors). */
export const getStructureIssues = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ issues: SiteIssue[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const [settings, structure, onSite] = await Promise.all([
      loadSettings(caller),
      loadStructure(caller),
      loadOnSiteCollections(caller),
    ]);
    if ("error" in settings) return fail(settings.error, "Não foi possível verificar o site.");
    if ("error" in structure) return fail(structure.error, "Não foi possível verificar o site.");
    return {
      ok: true,
      issues: structureIssues(structure, activeLanguages(settings.records), onSite),
    };
  },
);
