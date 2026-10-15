import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { mediaPublicStorage } from "@/lib/shared/storage/server";

import { VERSION_COLUMNS, latest, toItem, type RawVersion } from "./mappers";
import {
  createShareSchema,
  createVirtualFolderSchema,
  shareIdSchema,
  updateShareSchema,
  updateVirtualFolderSchema,
  virtualFolderIdSchema,
  virtualItemsSchema,
} from "./sharing-schemas";
import type {
  ShareKind,
  ShareStatus,
  ShareSummary,
  ShareTarget,
  VirtualFolder,
} from "./sharing-types";
import { signUrls } from "./signing";
import type { MediaItem } from "./types";
import { MediaStatus } from "@/lib/shared/media/types";

// Virtual folders -------------------------------------------------------------------------------

const toVirtualFolder = (
  row: Record<string, unknown>,
  counts: Map<string, number>,
): VirtualFolder => ({
  id: row["id"] as string,
  name: row["name"] as string,
  note: (row["note"] as string | null) ?? null,
  expiresAt: (row["expires_at"] as string | null) ?? null,
  createdAt: row["created_at"] as string,
  assetCount: counts.get(row["id"] as string) ?? 0,
});

/** Every virtual folder that has not expired. Needs `media.view`. */
export const listVirtualFolders = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ folders: VirtualFolder[] }>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;

    const [folders, counts] = await Promise.all([
      caller.supabase
        .from("media_virtual_folders")
        .select("id, name, note, expires_at, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      caller.supabase
        .from("media_virtual_folder_counts")
        .select("virtual_folder_id, asset_count")
        .limit(200),
    ]);
    const failure = folders.error ?? counts.error;
    if (failure) return fail(failure, "Não foi possível carregar as pastas virtuais.");

    const countOf = new Map(
      (counts.data ?? []).map((row) => [row.virtual_folder_id as string, Number(row.asset_count)]),
    );
    return {
      ok: true,
      folders: (folders.data ?? []).map((row) => toVirtualFolder(row, countOf)),
    };
  },
);

/** A virtual folder and the files in it. */
export const getVirtualFolder = createServerFn({ method: "GET" })
  .validator(virtualFolderIdSchema)
  .handler(async ({ data }): Promise<Result<{ folder: VirtualFolder; items: MediaItem[] }>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("media_virtual_folders")
      .select("id, name, note, expires_at, created_at")
      .eq("id", data.id)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a pasta virtual.");
    if (!row) return { ok: false, message: "Pasta virtual não encontrada ou já expirou." };

    const { data: links, error: linkError } = await caller.supabase
      .from("media_virtual_folder_items")
      .select("asset_id")
      .eq("virtual_folder_id", data.id)
      .limit(1000);
    if (linkError) return fail(linkError, "Não foi possível carregar a pasta virtual.");

    const ids = (links ?? []).map((link) => link.asset_id as string);
    let items: MediaItem[] = [];
    if (ids.length > 0) {
      const { data: assets, error: assetError } = await caller.supabase
        .from("media_assets")
        .select(`id, title, status, tags, created_at, media_versions(${VERSION_COLUMNS})`)
        .in("id", ids)
        .neq("status", "deleting")
        .order("title")
        .limit(1000);
      if (assetError) return fail(assetError, "Não foi possível carregar a pasta virtual.");

      const versions = (assets ?? []).flatMap((asset) =>
        ((asset.media_versions ?? []) as RawVersion[]).flatMap((version) => {
          const newest = latest((asset.media_versions ?? []) as RawVersion[]);
          return newest?.id === version.id ? [version.thumb_key, version.storage_key] : [];
        }),
      );
      const urls = await signUrls(caller, versions);
      items = (assets ?? []).map((asset) => toItem(asset, urls));
    }

    return {
      ok: true,
      folder: toVirtualFolder(
        row,
        new Map([[data.id, items.filter((i) => i.status === MediaStatus.Active).length]]),
      ),
      items,
    };
  });

export const createVirtualFolder = createServerFn({ method: "POST" })
  .validator(createVirtualFolderSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("create_virtual_folder", {
      p_name: data.name,
      p_note: data.note ?? null,
      p_mode: data.mode,
      p_days: data.days ?? null,
    });
    if (error) return fail(error, "Não foi possível criar a pasta virtual.");
    return { ok: true, id: id as string };
  });

export const updateVirtualFolder = createServerFn({ method: "POST" })
  .validator(updateVirtualFolderSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("update_virtual_folder", {
      p_id: data.id,
      p_name: data.name,
      p_note: data.note ?? null,
      p_mode: data.mode,
      p_days: data.days ?? null,
    });
    if (error) return fail(error, "Não foi possível salvar a pasta virtual.");
    return { ok: true };
  });

export const deleteVirtualFolder = createServerFn({ method: "POST" })
  .validator(virtualFolderIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("delete_virtual_folder", { p_id: data.id });
    if (error) return fail(error, "Não foi possível excluir a pasta virtual.");
    return { ok: true };
  });

export const addToVirtualFolder = createServerFn({ method: "POST" })
  .validator(virtualItemsSchema)
  .handler(async ({ data }): Promise<Result<{ added: number }>> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { data: added, error } = await caller.supabase.rpc("add_to_virtual_folder", {
      p_id: data.id,
      p_assets: data.assetIds,
    });
    if (error) return fail(error, "Não foi possível adicionar os arquivos.");
    return { ok: true, added: Number(added ?? 0) };
  });

export const removeFromVirtualFolder = createServerFn({ method: "POST" })
  .validator(virtualItemsSchema)
  .handler(async ({ data }): Promise<Result<{ removed: number }>> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { data: removed, error } = await caller.supabase.rpc("remove_from_virtual_folder", {
      p_id: data.id,
      p_assets: data.assetIds,
    });
    if (error) return fail(error, "Não foi possível remover os arquivos.");
    return { ok: true, removed: Number(removed ?? 0) };
  });

// Share links -----------------------------------------------------------------------------------

const UNAVAILABLE =
  "O compartilhamento por link precisa do armazenamento Cloudflare R2 configurado (STORAGE_PROVIDER=r2). Veja docs/armazenamento-r2.md.";

/** Whether links can be created and opened (they need storage that signs for the app itself). */
export const getShareAvailability = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ available: boolean }>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;
    return { ok: true, available: mediaPublicStorage() !== null };
  },
);

/** The share links, newest first, with what they point to and how they were used. */
export const listShares = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ shares: ShareSummary[] }>> => {
    const caller = await requireActionServer("media.share");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("media_shares")
      .select(
        "id, token, label, message, asset_id, folder_id, virtual_folder_id, include_subfolders, allow_download, expires_at, has_password, max_downloads, download_count, status, created_at, last_accessed_at, media_assets(title), media_folders(name), media_virtual_folders(name)",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return fail(error, "Não foi possível carregar os links.");

    const { data: stats } = await caller.supabase
      .from("media_share_stats")
      .select("share_id, views")
      .in(
        "share_id",
        (rows ?? []).map((row) => row.id as string),
      );
    const viewsOf = new Map(
      (stats ?? []).map((row) => [row.share_id as string, Number(row.views)]),
    );

    return {
      ok: true,
      shares: (rows ?? []).map((row): ShareSummary => {
        const kind: ShareKind | null = row.asset_id
          ? "asset"
          : row.folder_id
            ? "folder"
            : row.virtual_folder_id
              ? "virtual_folder"
              : null;
        const nameOf = (value: unknown, key: string) =>
          value && typeof value === "object" && key in value
            ? ((value as Record<string, string>)[key] ?? null)
            : null;
        return {
          id: row.id as string,
          token: row.token as string,
          label: row.label as string,
          message: (row.message as string | null) ?? null,
          kind,
          targetName:
            kind === "asset"
              ? nameOf(row.media_assets, "title")
              : kind === "folder"
                ? nameOf(row.media_folders, "name")
                : kind === "virtual_folder"
                  ? nameOf(row.media_virtual_folders, "name")
                  : null,
          includeSubfolders: row.include_subfolders as boolean,
          allowDownload: row.allow_download as boolean,
          expiresAt: (row.expires_at as string | null) ?? null,
          hasPassword: row.has_password as boolean,
          maxDownloads: (row.max_downloads as number | null) ?? null,
          downloadCount: Number(row.download_count),
          views: viewsOf.get(row.id as string) ?? 0,
          status: row.status as ShareStatus,
          createdAt: row.created_at as string,
          lastAccessedAt: (row.last_accessed_at as string | null) ?? null,
        };
      }),
    };
  },
);

export const createShare = createServerFn({ method: "POST" })
  .validator(createShareSchema)
  .handler(async ({ data }): Promise<Result<{ id: string; token: string }>> => {
    const caller = await requireActionServer("media.share");
    if (!caller) return denied;
    if (!mediaPublicStorage()) return { ok: false, message: UNAVAILABLE };

    const { data: created, error } = await caller.supabase.rpc("create_media_share", {
      p_kind: data.kind,
      p_target: data.targetId,
      p_label: data.label,
      p_message: data.message ?? null,
      p_expires_at: data.expiresAt,
      p_password: data.password,
      p_max_downloads: data.maxDownloads,
      p_allow_download: data.allowDownload,
      p_include_subfolders: data.includeSubfolders,
      p_follow_latest: data.followLatest,
    });
    if (error) return fail(error, "Não foi possível criar o link.");
    const result = created as { id: string; token: string };
    return { ok: true, id: result.id, token: result.token };
  });

export const updateShare = createServerFn({ method: "POST" })
  .validator(updateShareSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.share");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("update_media_share", {
      p_id: data.id,
      p_label: data.label,
      p_message: data.message ?? null,
      p_expires_at: data.expiresAt,
      p_max_downloads: data.maxDownloads,
      p_allow_download: data.allowDownload,
      p_password_action: data.passwordAction,
      p_password: data.password ?? null,
    });
    if (error) return fail(error, "Não foi possível salvar o link.");
    return { ok: true };
  });

export const revokeShare = createServerFn({ method: "POST" })
  .validator(shareIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.share");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("revoke_media_share", { p_id: data.id });
    if (error) return fail(error, "Não foi possível revogar o link.");
    return { ok: true };
  });

/** What has an active link now (for badges and the warning before moving files into it). */
export const listShareTargets = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ targets: ShareTarget[] }>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;
    const { data: rows, error } = await caller.supabase.rpc("active_share_targets");
    if (error) return fail(error, "Não foi possível carregar os compartilhamentos ativos.");
    return {
      ok: true,
      targets: ((rows ?? []) as Record<string, unknown>[]).map((row) => ({
        kind: row["target_kind"] as ShareKind,
        id: row["target_id"] as string,
        includeSubfolders: row["include_subfolders"] === true,
        expiresAt: (row["expires_at"] as string | null) ?? null,
      })),
    };
  },
);
