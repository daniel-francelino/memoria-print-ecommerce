import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { cleanSearch, denied, fail, rangeOf, type Page, type Result } from "@/lib/shared/server-utils";
import { mediaServerStorage } from "@/lib/shared/storage/server";

import { inspectImage } from "./image-info";
import {
  MAX_DERIVATIVE_BYTES,
  MAX_PIXELS,
  MAX_SESSIONS_PER_DAY,
  QUOTA_BYTES,
  formatBytes,
  isDocumentMime,
  maxBytesFor,
  MediaKind,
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
import { keysOf, latest, toItem, toVersion, VERSION_COLUMNS, type RawVersion } from "./mappers";
import { signUrls } from "./signing";
import type {
  MediaDetail,
  MediaFolder,
  MediaItem,
  MediaUsage,
  UploadOutcome,
  StorageAudit,
  StorageUsage,
  UploadTicket,
  UsageKind,
} from "./types";
import { ALL } from "@/lib/shared/enums";

/** Column and direction of each way of ordering the library. */
const SORTS = {
  recent: ["created_at", false],
  oldest: ["created_at", true],
  name_asc: ["title", true],
  name_desc: ["title", false],
  size_desc: ["size_bytes", false],
  size_asc: ["size_bytes", true],
} as const;

/** How much of the storage limit is taken. Needs `media.view`. */
export const getStorageUsage = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ usage: StorageUsage }>> => {
    const caller = await requireActionServer("media.view");
    if (!caller) return denied;
    const { data: used, error } = await caller.supabase.rpc("media_storage_used");
    if (error) return fail(error, "Não foi possível medir o armazenamento.");
    const { data: reserved } = await caller.supabase.rpc("media_storage_reserved");
    const { count } = await caller.supabase
      .from("media_assets")
      .select("id", { count: "exact", head: true })
      .neq("status", "deleting");
    return {
      ok: true,
      usage: {
        usedBytes: Number(used ?? 0),
        reservedBytes: Number(reserved ?? 0),
        limitBytes: QUOTA_BYTES,
        files: count ?? 0,
      },
    };
  },
);

/** Rows of a query, a thousand at a time (the API never returns more than that in one go). */
const allRows = async <T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[] | null> => {
  const rows: T[] = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
  return rows;
};

/**
 * Compares the bucket with the library, object by object: what the bucket really holds, what the library says
 * it holds, objects nothing points to and library files whose object is gone. Read-only; needs `media.delete`.
 */
export const auditStorage = createServerFn({ method: "POST" }).handler(
  async (): Promise<Result<{ audit: StorageAudit }>> => {
    const caller = await requireActionServer("media.delete");
    if (!caller) return denied;

    const storage = mediaServerStorage(caller);
    if (!storage.list) {
      return { ok: false, message: "Este armazenamento não permite listar os arquivos." };
    }
    const listing = await storage.list("");
    if (!listing) return { ok: false, message: "Não foi possível listar o bucket." };

    const versions = await allRows<Record<string, unknown>>((from, to) =>
      caller.supabase
        .from("media_versions")
        .select(
          "id, storage_key, thumb_key, display_key, size_bytes, extra_bytes, media_assets(status)",
        )
        .order("id")
        .range(from, to),
    );
    const sessions = await allRows<Record<string, unknown>>((from, to) =>
      caller.supabase
        .from("media_upload_sessions")
        .select("id, storage_key, thumb_key, display_key")
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .order("id")
        .range(from, to),
    );
    // Reference files of orders live in the same bucket, under `orders/`.
    const orderFiles = await allRows<Record<string, unknown>>((from, to) =>
      caller.supabase
        .from("order_attachments")
        .select("id, storage_key, thumb_key, display_key, size_bytes, extra_bytes")
        .order("id")
        .range(from, to),
    );
    const orderSessions = await allRows<Record<string, unknown>>((from, to) =>
      caller.supabase
        .from("order_attachment_uploads")
        .select("id, storage_key, thumb_key, display_key")
        .eq("status", "pending")
        .gt("expires_at", new Date().toISOString())
        .order("id")
        .range(from, to),
    );
    if (!versions || !sessions || !orderFiles || !orderSessions)
      return fail({ message: "audit" }, "Não foi possível ler a biblioteca.");

    const inBucket = new Map(listing.objects.map((object) => [object.key, object.size]));
    const known = new Set<string>();
    let libraryBytes = 0;
    let missingFiles = 0;
    let missingBytes = 0;
    let missingCopies = 0;
    for (const row of versions) {
      const keys = [row["storage_key"], row["thumb_key"], row["display_key"]] as (string | null)[];
      for (const key of keys) if (key) known.add(key);
      const asset = row["media_assets"] as { status?: string } | null;
      if (asset?.status !== "deleting") {
        libraryBytes += Number(row["size_bytes"] ?? 0) + Number(row["extra_bytes"] ?? 0);
      }
      if (!inBucket.has(row["storage_key"] as string)) {
        missingFiles += 1;
        missingBytes += Number(row["size_bytes"] ?? 0);
      }
      for (const copy of [row["thumb_key"], row["display_key"]] as (string | null)[]) {
        if (copy && !inBucket.has(copy)) missingCopies += 1;
      }
    }
    for (const row of [...sessions, ...orderSessions]) {
      for (const key of [row["storage_key"], row["thumb_key"], row["display_key"]] as string[]) {
        known.add(key);
      }
    }
    for (const row of orderFiles) {
      for (const key of [row["storage_key"], row["thumb_key"], row["display_key"]] as (
        string | null
      )[]) {
        if (key) known.add(key);
      }
      libraryBytes += Number(row["size_bytes"] ?? 0) + Number(row["extra_bytes"] ?? 0);
      if (!inBucket.has(row["storage_key"] as string)) {
        missingFiles += 1;
        missingBytes += Number(row["size_bytes"] ?? 0);
      }
    }

    let orphanObjects = 0;
    let orphanBytes = 0;
    let bucketBytes = 0;
    for (const object of listing.objects) {
      bucketBytes += object.size;
      if (!known.has(object.key)) {
        orphanObjects += 1;
        orphanBytes += object.size;
      }
    }

    return {
      ok: true,
      audit: {
        bucketBytes,
        bucketObjects: listing.objects.length,
        libraryBytes,
        orphans: { objects: orphanObjects, bytes: orphanBytes },
        missing: { files: missingFiles, bytes: missingBytes },
        missingCopies,
        truncated: listing.truncated,
      },
    };
  },
);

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
      .range(from, to);

    const [column, ascending] = SORTS[data.sort ?? "recent"];
    query = query.order(column, { ascending }).order("id");

    if (data.status !== ALL) query = query.eq("status", data.status);
    if (data.kind) {
      query =
        data.kind === MediaKind.Document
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

    if (error) return fail(error, "Não foi possível carregar o arquivo.");
    if (!row || row.status === "deleting") return { ok: false, message: "Arquivo não encontrado." };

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
    if (!rows?.length) return { ok: false, message: "Arquivo não encontrado." };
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
    if (!rows?.length) return { ok: false, message: "Arquivo não encontrado." };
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
          ? "O arquivo tem utilizações que impedem a eliminação."
          : fail(error, "Não foi possível excluir o arquivo.").message,
      };
    }

    const removed = await mediaServerStorage(caller).remove((keys as string[]) ?? []);
    if (!removed.ok) {
      return {
        ok: false,
        message: "Não foi possível remover os arquivos do armazenamento. Tente de novo.",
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
    const { data: reserved } = await caller.supabase.rpc("media_storage_reserved");
    const taken = Number(used ?? 0) + Number(reserved ?? 0);
    const incoming = data.files.reduce((sum, file) => sum + file.size, 0);
    if (taken + incoming > QUOTA_BYTES) {
      const free = Math.max(QUOTA_BYTES - taken, 0);
      return {
        ok: false,
        message: `Sem espaço suficiente: restam ${formatBytes(free)} dos ${formatBytes(QUOTA_BYTES)} e estes arquivos ocupam ${formatBytes(incoming)}. Os arquivos existentes mantêm-se.`,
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
        // The original is only accepted with the type declared for it; the copies are not typed.
        const target = await storage.createUploadTarget(
          keys[kind],
          kind === "original" ? file.mime : undefined,
        );
        if (!target) return { ok: false, message: "Não foi possível preparar o upload." };
        signed[kind] = target;
      }
      tickets.push({ sessionId: session.id as string, uploads: signed });
    }
    return { ok: true, tickets };
  });

/** `image/webp; charset=x` → `image/webp`. */
const baseType = (contentType: string) => (contentType.split(";")[0] ?? "").trim().toLowerCase();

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
        return { ok: false, message: "Este upload não é mais válido. Envie o arquivo de novo." };
      }

      const storage = mediaServerStorage(caller);
      // Measure before reading: the bucket may not limit sizes, and a huge object must never be
      // pulled into memory.
      const info = await storage.stat(target.storage_key);
      if (!info) {
        return { ok: false, message: "O arquivo não chegou ao armazenamento. Tente de novo." };
      }
      if (
        info.size > maxBytesFor(String(session.mime)) ||
        info.size !== Number(session.size_bytes)
      ) {
        return discard(caller, target, "O tamanho do arquivo não corresponde ao esperado.");
      }
      // The type the object is served with must be the declared one (the bucket does not enforce
      // it), so a file cannot be stored as one type and later served as another.
      if (info.contentType !== null && baseType(info.contentType) !== String(session.mime)) {
        return discard(caller, target, "O tipo do arquivo não corresponde ao esperado.");
      }
      let extraBytes = 0;
      for (const key of [target.thumb_key, target.display_key]) {
        const copy = await storage.stat(key);
        extraBytes += copy?.size ?? 0;
        if (copy && copy.size > MAX_DERIVATIVE_BYTES) {
          return discard(caller, target, "Uma das cópias reduzidas excede o limite de tamanho.");
        }
        if (copy && copy.contentType !== null && !baseType(copy.contentType).startsWith("image/")) {
          return discard(caller, target, "Uma das cópias reduzidas não é uma imagem.");
        }
      }

      const blob = await storage.download(target.storage_key);
      if (!blob) {
        return { ok: false, message: "O arquivo não chegou ao armazenamento. Tente de novo." };
      }

      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      // What the file really is decides, not what the browser declared.
      let width: number | null = null;
      let height: number | null = null;
      if (isDocumentMime(String(session.mime))) {
        if (!inspectPdf(bytes)) return discard(caller, target, "O arquivo não é um PDF válido.");
      } else {
        const info = inspectImage(bytes);
        if (!info || info.mime !== session.mime) {
          return discard(caller, target, "O arquivo não é uma imagem JPEG, PNG ou WebP válida.");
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
        p_extra_bytes: extraBytes,
      });
      if (error) return fail(error, "Não foi possível concluir o upload.");

      // Every upload is a new file (a name already taken is numbered by the database).
      return { ok: true, ...(outcome as UploadOutcome) };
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
    if (error) return fail(error, "Não foi possível excluir a pasta.");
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
