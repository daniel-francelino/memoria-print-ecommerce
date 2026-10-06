import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/auth/server-guards";
import { cleanSearch, denied, fail, rangeOf, type Page, type Result } from "@/lib/server-utils";
import { mediaServerStorage } from "@/lib/storage";

import { inspectImage } from "./image-info";
import {
  MAX_PIXELS,
  MAX_SESSIONS_PER_DAY,
  QUOTA_BYTES,
  isDocumentMime,
  maxBytesFor,
} from "./limits";
import { inspectPdf } from "./pdf-info";
import {
  confirmUploadSchema,
  createFolderSchema,
  createUploadsSchema,
  folderIdSchema,
  listMediaSchema,
  mediaIdSchema,
  moveMediaSchema,
  renameFolderSchema,
  sessionSchema,
  setMediaStatusSchema,
  updateMediaSchema,
} from "./schemas";
import { signUrls } from "./signing";
import type {
  MediaDetail,
  MediaFolder,
  MediaItem,
  MediaStatus,
  MediaUsage,
  MediaVersionInfo,
  UploadOutcome,
  UploadTicket,
  UsageKind,
} from "./types";

type RawVersion = {
  id: string;
  version_number: number;
  storage_key: string;
  thumb_key: string | null;
  display_key: string | null;
  mime: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  original_name: string | null;
  created_at: string;
};

const VERSION_COLUMNS =
  "id, version_number, storage_key, thumb_key, display_key, mime, size_bytes, width, height, original_name, created_at";

const toVersion = (raw: RawVersion, urls: Map<string, string>): MediaVersionInfo => ({
  id: raw.id,
  versionNumber: raw.version_number,
  mime: raw.mime,
  sizeBytes: Number(raw.size_bytes),
  width: raw.width,
  height: raw.height,
  originalName: raw.original_name,
  createdAt: raw.created_at,
  // Derivatives are optional: fall back to the original when one is missing.
  thumbUrl:
    urls.get(raw.thumb_key ?? "") ??
    urls.get(raw.display_key ?? "") ??
    urls.get(raw.storage_key) ??
    null,
  displayUrl: urls.get(raw.display_key ?? "") ?? urls.get(raw.storage_key) ?? null,
});

const latest = (versions: RawVersion[]) =>
  [...versions].sort((a, b) => b.version_number - a.version_number)[0];

const toItem = (row: Record<string, unknown>, urls: Map<string, string>): MediaItem => {
  const newest = latest((row["media_versions"] ?? []) as RawVersion[]);
  return {
    id: row["id"] as string,
    title: row["title"] as string,
    status: row["status"] as MediaStatus,
    tags: (row["tags"] ?? []) as string[],
    createdAt: row["created_at"] as string,
    version: newest ? toVersion(newest, urls) : null,
  };
};

const keysOf = (versions: RawVersion[]) =>
  versions.flatMap((version) => [version.thumb_key, version.display_key, version.storage_key]);

/** The library: one page of files with a thumbnail each. Needs `media.view`. */
export const listMedia = createServerFn({ method: "GET" })
  .validator(listMediaSchema)
  .handler(async ({ data }): Promise<Result<Page<MediaItem>>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    // Filtering by kind needs an inner join, so only the matching files are counted and listed.
    const versions = data.kind ? "media_versions!inner" : "media_versions";
    let query = caller.supabase
      .from("media_assets")
      .select(`id, title, status, tags, created_at, ${versions}(${VERSION_COLUMNS})`, {
        count: "exact",
      })
      .neq("status", "deleting")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);

    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.kind) {
      query =
        data.kind === "document"
          ? query.eq("media_versions.mime", "application/pdf")
          : query.like("media_versions.mime", "image/%");
    }

    const search = cleanSearch(data.search);
    // Searching looks in the whole library; browsing shows one folder at a time.
    if (!search && data.folderId !== undefined) {
      query =
        data.folderId === null ? query.is("folder_id", null) : query.eq("folder_id", data.folderId);
    }
    if (search) query = query.or(`title.ilike.%${search}%,tags.cs.{${search.toLowerCase()}}`);

    if (data.usage === "unused") {
      const { data: used } = await caller.supabase
        .from("media_usages")
        .select("asset_id")
        .limit(5000);
      const ids = [...new Set((used ?? []).map((row) => row.asset_id as string))];
      if (ids.length > 0) query = query.not("id", "in", `(${ids.join(",")})`);
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar a biblioteca.");

    const urls = await signUrls(
      caller,
      rows.flatMap(
        (row) => keysOf((row.media_versions ?? []) as RawVersion[]).filter(Boolean) as string[],
      ),
    );
    return { ok: true, total: count ?? 0, rows: rows.map((row) => toItem(row, urls)) };
  });

export const getMedia = createServerFn({ method: "GET" })
  .validator(mediaIdSchema)
  .handler(async ({ data }): Promise<Result<MediaDetail>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("media_assets")
      .select(`id, title, status, tags, created_at, media_versions(${VERSION_COLUMNS})`)
      .eq("id", data.id)
      .maybeSingle();

    if (error) return fail(error, "Não foi possível carregar o ficheiro.");
    if (!row || row.status === "deleting")
      return { ok: false, message: "Ficheiro não encontrado." };

    const rawVersions = (row.media_versions ?? []) as RawVersion[];
    const urls = await signUrls(caller, keysOf(rawVersions).filter(Boolean) as string[]);

    const { data: usages } = await caller.supabase
      .from("media_usages")
      .select("kind, ref_id, label")
      .eq("asset_id", data.id)
      .limit(100);

    const newest = latest(rawVersions);
    const original = newest
      ? await signUrls(caller, [newest.storage_key], 300, newest.original_name ?? undefined)
      : new Map<string, string>();

    return {
      ok: true,
      item: toItem(row, urls),
      versions: [...rawVersions]
        .sort((a, b) => b.version_number - a.version_number)
        .map((version) => toVersion(version, urls)),
      usages: (usages ?? []).map((usage): MediaUsage => ({
        kind: usage.kind as UsageKind,
        refId: usage.ref_id as string,
        label: usage.label as string,
      })),
      originalUrl: newest ? (original.get(newest.storage_key) ?? null) : null,
    };
  });

export const updateMedia = createServerFn({ method: "POST" })
  .validator(updateMediaSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("media_assets")
      .update({ title: data.title, tags: [...new Set(data.tags.map((tag) => tag.toLowerCase()))] })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Ficheiro não encontrado." };
    return { ok: true };
  });

/** Archiving removes a file from new selections; existing usages keep working. */
export const setMediaStatus = createServerFn({ method: "POST" })
  .validator(setMediaStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("media_assets")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Ficheiro não encontrado." };
    return { ok: true };
  });

/**
 * Deletes a file for good, in three steps because storage and database are not one
 * transaction: block new usages, remove the objects, then remove the rows. If the storage
 * step fails the asset stays blocked and the deletion can simply be tried again.
 */
export const deleteMedia = createServerFn({ method: "POST" })
  .validator(mediaIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.delete");
    if (!caller) return denied;

    const { data: keys, error } = await caller.supabase.rpc("begin_delete_media_asset", {
      p_asset: data.id,
    });
    if (error) {
      return {
        ok: false,
        message: error.message.includes("media_in_use")
          ? "O ficheiro tem utilizações que impedem a eliminação."
          : fail(error, "Não foi possível eliminar o ficheiro.").message,
      };
    }

    const removed = await mediaServerStorage(caller).remove((keys as string[]) ?? []);
    if (!removed.ok) {
      return {
        ok: false,
        message: "Não foi possível remover os ficheiros do armazenamento. Tente de novo.",
      };
    }

    const { error: finishError } = await caller.supabase.rpc("finish_delete_media_asset", {
      p_asset: data.id,
    });
    if (finishError) return fail(finishError, "Não foi possível concluir a eliminação.");
    return { ok: true };
  });

// Uploads -----------------------------------------------------------------------------

/**
 * Step 1: the server checks the rules, reserves the quota and opens one session per file with
 * opaque storage paths; the browser then uploads straight to the private bucket.
 */
export const createUploadSessions = createServerFn({ method: "POST" })
  .validator(createUploadsSchema)
  .handler(async ({ data }): Promise<Result<{ tickets: UploadTicket[] }>> => {
    const caller = await requireActionServer("media.upload");
    if (!caller) return denied;

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: today } = await caller.supabase
      .from("media_upload_sessions")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since);
    if ((today ?? 0) + data.files.length > MAX_SESSIONS_PER_DAY) {
      return { ok: false, message: "Atingiu o limite de uploads por dia. Tente amanhã." };
    }

    const { data: used } = await caller.supabase.rpc("media_storage_used");
    const incoming = data.files.reduce((sum, file) => sum + file.size, 0);
    if (Number(used ?? 0) + incoming > QUOTA_BYTES) {
      return {
        ok: false,
        message: "O armazenamento disponível esgotou-se. Os ficheiros existentes mantêm-se.",
      };
    }

    const storage = mediaServerStorage(caller);
    const tickets: UploadTicket[] = [];
    for (const file of data.files) {
      const base = `editorial/${crypto.randomUUID()}`;
      // Documents have no smaller copies; their two spare keys are never uploaded.
      const keys = { original: base, thumb: `${base}-thumb`, display: `${base}-display` };
      const wanted = (
        isDocumentMime(file.mime) ? ["original"] : Object.keys(keys)
      ) as (keyof typeof keys)[];

      const { data: session, error } = await caller.supabase
        .from("media_upload_sessions")
        .insert({
          storage_key: keys.original,
          thumb_key: keys.thumb,
          display_key: keys.display,
          mime: file.mime,
          size_bytes: file.size,
          original_name: file.name,
        })
        .select("id")
        .single();
      if (error) return fail(error, "Não foi possível preparar o upload.");

      const signed = {} as UploadTicket["uploads"];
      for (const kind of wanted) {
        const target = await storage.createUploadTarget(keys[kind]);
        if (!target) return { ok: false, message: "Não foi possível preparar o upload." };
        signed[kind] = target;
      }
      tickets.push({ sessionId: session.id as string, uploads: signed });
    }
    return { ok: true, tickets };
  });

const sha256 = async (buffer: ArrayBuffer) => {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** Drops a session's objects (best effort) and marks the session rejected. */
const discard = async (
  caller: Caller,
  session: { id: string; storage_key: string; thumb_key: string; display_key: string },
  message: string,
) => {
  await mediaServerStorage(caller).remove([
    session.storage_key,
    session.thumb_key,
    session.display_key,
  ]);
  await caller.supabase.rpc("reject_upload_session", { p_session: session.id });
  return { ok: false, message } as const;
};

/**
 * Step 3: the server downloads what was uploaded and checks the real content (not the
 * declared type), the size and the pixel limit; only then is the file added to the library.
 * Repeating it is safe: the same session always gives the same result.
 */
export const confirmUpload = createServerFn({ method: "POST" })
  .validator(confirmUploadSchema)
  .handler(async ({ data }): Promise<Result<UploadOutcome>> => {
    const caller = await requireActionServer("media.upload");
    if (!caller) return denied;

    const { data: session } = await caller.supabase
      .from("media_upload_sessions")
      .select("id, storage_key, thumb_key, display_key, mime, size_bytes, status")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!session) return { ok: false, message: "Sessão de upload não encontrada." };

    const target = {
      id: session.id as string,
      storage_key: session.storage_key as string,
      thumb_key: session.thumb_key as string,
      display_key: session.display_key as string,
    };

    if (session.status !== "confirmed") {
      if (session.status !== "pending") {
        return { ok: false, message: "Este upload já não é válido. Carregue o ficheiro de novo." };
      }

      const storage = mediaServerStorage(caller);
      const blob = await storage.download(target.storage_key);
      if (!blob) {
        return { ok: false, message: "O ficheiro não chegou ao armazenamento. Tente de novo." };
      }

      if (
        blob.size > maxBytesFor(String(session.mime)) ||
        blob.size !== Number(session.size_bytes)
      ) {
        return discard(caller, target, "O tamanho do ficheiro não corresponde ao esperado.");
      }

      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      // What the file really is decides, not what the browser declared.
      let width: number | null = null;
      let height: number | null = null;
      if (isDocumentMime(String(session.mime))) {
        if (!inspectPdf(bytes)) return discard(caller, target, "O ficheiro não é um PDF válido.");
      } else {
        const info = inspectImage(bytes);
        if (!info || info.mime !== session.mime) {
          return discard(caller, target, "O ficheiro não é uma imagem JPEG, PNG ou WebP válida.");
        }
        if (info.width * info.height > MAX_PIXELS) {
          return discard(caller, target, "A imagem excede o limite de 40 milhões de píxeis.");
        }
        width = info.width;
        height = info.height;
      }

      const { data: outcome, error } = await caller.supabase.rpc("finalize_media_upload", {
        p_session: data.sessionId,
        p_title: data.title ?? null,
        p_checksum: await sha256(buffer),
        p_size: blob.size,
        p_width: width,
        p_height: height,
      });
      if (error) return fail(error, "Não foi possível concluir o upload.");

      const result = outcome as { assetId: string; versionId: string; reused: boolean };
      // The same file was already in the library: keep that one, drop the duplicate objects.
      if (result.reused) {
        await storage.remove([target.storage_key, target.thumb_key, target.display_key]);
      }
      return { ok: true, ...result };
    }

    // Already confirmed: return the same outcome.
    const { data: outcome, error } = await caller.supabase.rpc("finalize_media_upload", {
      p_session: data.sessionId,
      p_title: null,
      p_checksum: "",
      p_size: 1,
      p_width: 1,
      p_height: 1,
    });
    if (error) return fail(error, "Não foi possível concluir o upload.");
    return { ok: true, ...(outcome as UploadOutcome) };
  });

/** Cancels an upload that was not confirmed: removes its objects and closes the session. */
export const cancelUpload = createServerFn({ method: "POST" })
  .validator(sessionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.upload");
    if (!caller) return denied;

    const { data: session } = await caller.supabase
      .from("media_upload_sessions")
      .select("id, storage_key, thumb_key, display_key, status")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!session || session.status !== "pending") return { ok: true };

    await discard(
      caller,
      {
        id: session.id as string,
        storage_key: session.storage_key as string,
        thumb_key: session.thumb_key as string,
        display_key: session.display_key as string,
      },
      "",
    );
    return { ok: true };
  });

/** Removes the temporary objects of abandoned uploads (expired sessions only). */
export const cleanupAbandonedUploads = createServerFn({ method: "POST" }).handler(
  async (): Promise<Result<{ removed: number }>> => {
    const caller = await requireActionServer("media.delete");
    if (!caller) return denied;

    const { data: keys, error } = await caller.supabase.rpc("claim_expired_upload_sessions", {
      p_limit: 100,
    });
    if (error) return fail(error);

    const list = (keys as string[]) ?? [];
    if (list.length > 0) {
      await mediaServerStorage(caller).remove(list);
    }
    return { ok: true, removed: list.length / 3 };
  },
);

// Folders -------------------------------------------------------------------------------------------------

/** Every folder with the number of files directly inside (a few rows: folders are few). */
export const listMediaFolders = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ folders: MediaFolder[] }>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;

    const [folders, counts] = await Promise.all([
      caller.supabase.from("media_folders").select("id, parent_id, name").order("name").limit(500),
      caller.supabase.from("media_folder_counts").select("folder_id, asset_count").limit(500),
    ]);
    const failure = folders.error ?? counts.error;
    if (failure) return fail(failure, "Não foi possível carregar as pastas.");

    const countOf = new Map(
      (counts.data ?? []).map((row) => [row.folder_id as string, Number(row.asset_count)]),
    );
    return {
      ok: true,
      folders: (folders.data ?? []).map((row) => ({
        id: row.id as string,
        parentId: row.parent_id as string | null,
        name: row.name as string,
        assetCount: countOf.get(row.id as string) ?? 0,
      })),
    };
  },
);

export const createMediaFolder = createServerFn({ method: "POST" })
  .validator(createFolderSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("create_media_folder", {
      p_parent: data.parentId,
      p_name: data.name,
    });
    if (error) return fail(error, "Não foi possível criar a pasta.");
    return { ok: true, id: id as string };
  });

export const renameMediaFolder = createServerFn({ method: "POST" })
  .validator(renameFolderSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("rename_media_folder", {
      p_id: data.id,
      p_name: data.name,
    });
    if (error) return fail(error, "Não foi possível renomear a pasta.");
    return { ok: true };
  });

export const deleteMediaFolder = createServerFn({ method: "POST" })
  .validator(folderIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("media.delete");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("delete_media_folder", { p_id: data.id });
    if (error) return fail(error, "Não foi possível eliminar a pasta.");
    return { ok: true };
  });

export const moveMedia = createServerFn({ method: "POST" })
  .validator(moveMediaSchema)
  .handler(async ({ data }): Promise<Result<{ moved: number }>> => {
    const caller = await requireActionServer("media.update");
    if (!caller) return denied;
    const { data: moved, error } = await caller.supabase.rpc("move_media_assets", {
      p_assets: data.assetIds,
      p_folder: data.folderId,
    });
    if (error) return fail(error, "Não foi possível mover as imagens.");
    return { ok: true, moved: Number(moved ?? 0) };
  });
