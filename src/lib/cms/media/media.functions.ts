import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { mediaServerStorage } from "@/lib/shared/storage/server";
import { sitePublicStorage } from "@/lib/shared/storage/public-storage";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

import { siteImagePicturesSchema, siteMediaVersionSchema } from "@/lib/shared/content/schemas";
import { versionPictures, type VersionPicture } from "@/lib/cms/showcase/showcase.functions";
import type { SiteIssue, SiteMediaItem } from "@/lib/shared/content/types";

/** Longest side of the large web copy made at upload (src/hooks/use-media-upload.ts). */
const LARGE_SIDE = 1600;

type MediaStatusRow = {
  version_id: string;
  title: string;
  asset_status: string;
  thumb_key: string | null;
  display_key: string | null;
  width: number | null;
  height: number | null;
  published: boolean;
};

/** The images a snapshot needs (the working copy, or a release) and whether they are public. */
export const loadMediaStatus = async (caller: Caller, releaseId: string | null) => {
  const { data, error } = await caller.supabase.rpc("site_media_status", {
    p_release: releaseId,
  });
  if (error) return { error };
  return { rows: (data ?? []) as MediaStatusRow[] };
};

const canPublishMedia = async (caller: Caller) => {
  const { data } = await caller.supabase.rpc("has_action", { p_action: "media.publish" });
  return data === true;
};

/** What blocks or announces the publication of images (for the checks before publishing). */
export const mediaIssues = async (caller: Caller, rows: MediaStatusRow[]): Promise<SiteIssue[]> => {
  const issues: SiteIssue[] = [];
  for (const row of rows) {
    if (!row.thumb_key || !row.display_key || !row.width || !row.height) {
      issues.push({
        level: "error",
        group: "media",
        message: `A imagem «${row.title}» não tem cópia para a web. Envie-a novamente para a biblioteca e escolha a nova.`,
      });
    } else if (row.asset_status !== "active") {
      issues.push({
        level: "warning",
        group: "media",
        message: `A imagem «${row.title}» está arquivada na biblioteca, mas continua em uso no site.`,
      });
    }
  }
  const pending = rows.filter((row) => !row.published).length;
  if (pending > 0 && !(await canPublishMedia(caller))) {
    issues.push({
      level: "error",
      group: "media",
      message: `${pending === 1 ? "Há 1 imagem nova" : `Há ${pending} imagens novas`} para tornar públicas e seu perfil não tem a permissão «Publicar imagens no site».`,
    });
  }
  return issues;
};

const hex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const extensionOf = (contentType: string) =>
  contentType.includes("png") ? "png" : contentType.includes("jpeg") ? "jpg" : "webp";

const scaled = (width: number, height: number, side: number) => {
  const scale = Math.min(1, side / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/**
 * Makes public every image the snapshot needs and is not public yet: copies its two web copies
 * (never the original) to the public space, named by the hash of their content, and records them.
 * Runs before publishing and before restoring a release.
 */
export const ensureSiteMedia = async (
  caller: Caller,
  releaseId: string | null,
): Promise<{ ok: true; published: number } | { ok: false; message: string }> => {
  const status = await loadMediaStatus(caller, releaseId);
  if ("error" in status) return fail(status.error, "Não foi possível verificar as imagens.");
  const pending = status.rows.filter((row) => !row.published);
  if (pending.length === 0) return { ok: true, published: 0 };
  if (!(await canPublishMedia(caller))) {
    return {
      ok: false,
      message: "Há imagens novas para tornar públicas e seu perfil não tem essa permissão.",
    };
  }

  const target = sitePublicStorage(caller);
  if (typeof target === "string") return { ok: false, message: target };
  const source = mediaServerStorage(caller);

  for (const row of pending) {
    if (!row.thumb_key || !row.display_key || !row.width || !row.height) {
      return { ok: false, message: `A imagem «${row.title}» não tem cópia para a web.` };
    }
    const [small, large] = await Promise.all([
      source.download(row.thumb_key),
      source.download(row.display_key),
    ]);
    if (!small || !large) {
      return { ok: false, message: `Não foi possível ler as cópias da imagem «${row.title}».` };
    }
    const keys: string[] = [];
    for (const [blob, size] of [
      [small, "400"],
      [large, "1600"],
    ] as const) {
      const contentType = blob.type || "image/webp";
      const hash = hex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())).slice(
        0,
        32,
      );
      const key = `site/${hash}-${size}.${extensionOf(contentType)}`;
      const put = await target.put(key, blob, contentType);
      if (!put.ok) return put;
      keys.push(key);
    }
    const [smallKey = "", largeKey = ""] = keys;
    const largeSize = scaled(row.width, row.height, LARGE_SIDE);
    const { error } = await caller.supabase.rpc("site_record_media", {
      p_version: row.version_id,
      p_small_key: smallKey,
      p_small_url: target.urlOf(smallKey),
      p_large_key: largeKey,
      p_large_url: target.urlOf(largeKey),
      p_width: largeSize.width,
      p_height: largeSize.height,
    });
    if (error) return fail(error, "Não foi possível registrar a imagem publicada.");
  }
  return { ok: true, published: pending.length };
};

/** Every image of the site: public ones and those the next publication will make public. */
export const listSiteMedia = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ items: SiteMediaItem[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const { data, error } = await caller.supabase.rpc("site_media_library");
    if (error) return fail(error, "Não foi possível carregar as imagens do site.");
    const rows = (data ?? []) as Record<string, unknown>[];
    const pictures = await versionPictures(
      caller,
      rows.filter((row) => row["status"] !== "active").map((row) => row["version_id"] as string),
    );
    return {
      ok: true,
      items: rows.map((row) => {
        const versionId = row["version_id"] as string;
        return {
          versionId,
          title: row["title"] as string,
          status: row["status"] as SiteMediaItem["status"],
          smallUrl: (row["small_url"] as string | null) ?? null,
          width: (row["width"] as number | null) ?? null,
          height: (row["height"] as number | null) ?? null,
          inDraft: Boolean(row["in_draft"]),
          inLatest: Boolean(row["in_latest"]),
          publishedAt: (row["published_at"] as string | null) ?? null,
          publishedByName: (row["published_by_name"] as string | null) ?? null,
          thumbUrl: pictures[versionId]?.thumbUrl ?? null,
        };
      }),
    };
  },
);

/** Takes the copies of an image off the public space (only when the site no longer uses it). */
export const revokeSiteMedia = createServerFn({ method: "POST" })
  .validator(siteMediaVersionSchema)
  .handler(async ({ data }): Promise<Result<{ warning: string | null }>> => {
    const caller = await requireActionServer("media.publish");
    if (!caller) return denied;

    const { data: keys, error } = await caller.supabase.rpc("site_revoke_media", {
      p_version: data.versionId,
    });
    if (error) return fail(error, "Não foi possível retirar a imagem.");
    const target = sitePublicStorage(caller);
    if (typeof target === "string") return { ok: true, warning: target };
    const removed = await target.remove(((keys ?? []) as string[]).filter(Boolean));
    return { ok: true, warning: removed.ok ? null : removed.message };
  });

/** Thumbnails of library versions used by the content, for the editors. */
export const getSiteImagePictures = createServerFn({ method: "GET" })
  .validator(siteImagePicturesSchema)
  .handler(async ({ data }): Promise<Result<{ pictures: Record<string, VersionPicture> }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    return { ok: true, pictures: await versionPictures(caller, data.ids) };
  });
