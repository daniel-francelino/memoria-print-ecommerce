import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { inspectImage } from "@/lib/shared/media/image-info";
import {
  MAX_DERIVATIVE_BYTES,
  MAX_PIXELS,
  MAX_SESSIONS_PER_DAY,
  QUOTA_BYTES,
  formatBytes,
  isDocumentMime,
  maxBytesFor,
} from "@/lib/shared/media/limits";
import { inspectPdf } from "@/lib/shared/media/pdf-info";
import { signUrls } from "@/lib/shared/media/signing";
import type { UploadTicket } from "@/lib/shared/media/types";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { mediaServerStorage } from "@/lib/shared/storage/server";

import {
  addOrderReferenceLinkSchema,
  confirmOrderUploadSchema,
  createOrderUploadsSchema,
  orderAttachmentLinkSchema,
  orderRefSchema,
  orderUploadSessionSchema,
  removeOrderAttachmentSchema,
  removeOrderReferenceLinkSchema,
  updateOrderAttachmentSchema,
} from "./attachments-schemas";
import {
  MAX_ORDER_ATTACHMENTS,
  type OrderAttachment,
  type OrderAttachmentOutcome,
  type OrderReferenceLink,
} from "./attachments-types";

/**
 * Reference files of an order. They share the library's bucket and upload path (R2 or Supabase
 * Storage, whichever is configured) but live under `orders/` and in their own tables: they never
 * reach the editorial library, a share or another order. See docs/encomendas-acompanhamento-cliente.md.
 */

const COLUMNS =
  "id, item_id, title, note, source, mime, size_bytes, width, height, original_name, created_at, storage_key, thumb_key, display_key";

/** The files of an order with a thumbnail and a display link each. Needs `orders.view`. */
export const listOrderAttachments = createServerFn({ method: "GET" })
  .validator(orderRefSchema)
  .handler(async ({ data }): Promise<Result<{ attachments: OrderAttachment[] }>> => {
    const caller = await requireActionServer("orders.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("order_attachments")
      .select(COLUMNS)
      .eq("order_id", data.orderId)
      .eq("status", "active")
      .eq("purpose", "reference")
      .order("created_at");
    if (error) return fail(error, "Não foi possível carregar as referências.");

    const list = rows ?? [];
    const images = list.filter((row) => !isDocumentMime(String(row["mime"])));
    const links = await signUrls(
      caller,
      images.flatMap((row) => [
        row["thumb_key"] as string | null,
        row["display_key"] as string | null,
        row["storage_key"] as string,
      ]),
    );

    return {
      ok: true,
      attachments: list.map((row) => {
        const document = isDocumentMime(String(row["mime"]));
        const own = (key: unknown) => (typeof key === "string" ? (links.get(key) ?? null) : null);
        const display = document ? null : (own(row["display_key"]) ?? own(row["storage_key"]));
        return {
          id: row["id"] as string,
          itemId: row["item_id"] as string | null,
          title: row["title"] as string,
          note: row["note"] as string | null,
          source: row["source"] as OrderAttachment["source"],
          mime: row["mime"] as string,
          sizeBytes: Number(row["size_bytes"]),
          width: row["width"] as number | null,
          height: row["height"] as number | null,
          originalName: row["original_name"] as string | null,
          createdAt: row["created_at"] as string,
          thumbUrl: document ? null : (own(row["thumb_key"]) ?? display),
          displayUrl: display,
        };
      }),
    };
  });

/** A short-lived link to the original file, to open or download it. Needs `orders.view`. */
export const getOrderAttachmentLink = createServerFn({ method: "POST" })
  .validator(orderAttachmentLinkSchema)
  .handler(async ({ data }): Promise<Result<{ url: string }>> => {
    const caller = await requireActionServer("orders.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("order_attachments")
      .select("storage_key, original_name, title, mime")
      .eq("id", data.id)
      .eq("status", "active")
      .maybeSingle();
    if (error) return fail(error, "Não foi possível abrir o arquivo.");
    if (!row) return { ok: false, message: "Arquivo não encontrado." };

    const key = row["storage_key"] as string;
    const links = await signUrls(caller, [key], 300, (row["original_name"] as string) ?? "arquivo");
    const url = links.get(key);
    if (!url) return { ok: false, message: "Não foi possível abrir o arquivo." };
    return { ok: true, url };
  });

/**
 * Step 1: the server checks the rules, reserves the quota and opens one session per file with
 * opaque storage paths; the browser then uploads straight to the bucket.
 */
export const createOrderAttachmentUploads = createServerFn({ method: "POST" })
  .validator(createOrderUploadsSchema)
  .handler(async ({ data }): Promise<Result<{ tickets: UploadTicket[] }>> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { data: order } = await caller.supabase
      .from("orders")
      .select("id, status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!order) return { ok: false, message: "Encomenda não encontrada." };
    if (order["status"] === "completed" || order["status"] === "cancelled") {
      return { ok: false, message: "Esta encomenda já está concluída ou cancelada." };
    }
    const art = data.purpose === "art";
    if (art) {
      if (!data.itemId || data.files.length !== 1) {
        return { ok: false, message: "A arte é um arquivo por versão, de um item da encomenda." };
      }
      if (!["confirmed", "in_progress", "ready"].includes(String(order["status"]))) {
        return {
          ok: false,
          message: "A arte só pode ser enviada em uma encomenda confirmada e em andamento.",
        };
      }
    }
    if (!art && data.itemId && order["status"] === "draft") {
      return {
        ok: false,
        message:
          "Num rascunho as referências ficam na encomenda toda. Confirme a encomenda para ligá-las a um item.",
      };
    }
    if (data.itemId) {
      const { data: line } = await caller.supabase
        .from("order_items")
        .select("id")
        .eq("id", data.itemId)
        .eq("order_id", data.orderId)
        .maybeSingle();
      if (!line) return { ok: false, message: "Esse item não pertence a esta encomenda." };
    }

    const { count: active } = await caller.supabase
      .from("order_attachments")
      .select("id", { count: "exact", head: true })
      .eq("order_id", data.orderId)
      .eq("status", "active")
      .eq("purpose", "reference");
    if (!art && (active ?? 0) + data.files.length > MAX_ORDER_ATTACHMENTS) {
      return {
        ok: false,
        message: `Uma encomenda guarda até ${MAX_ORDER_ATTACHMENTS} arquivos de referência.`,
      };
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: today } = await caller.supabase
      .from("order_attachment_uploads")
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
        message: `Sem espaço suficiente: restam ${formatBytes(free)} dos ${formatBytes(QUOTA_BYTES)} e estes arquivos ocupam ${formatBytes(incoming)}.`,
      };
    }

    const storage = mediaServerStorage(caller);
    const tickets: UploadTicket[] = [];
    for (const file of data.files) {
      const base = `orders/${data.orderId}/${crypto.randomUUID()}`;
      const keys = { original: base, thumb: `${base}-thumb`, display: `${base}-display` };
      // Documents have no smaller copies; their two spare keys are never uploaded.
      const wanted = (
        isDocumentMime(file.mime) ? ["original"] : Object.keys(keys)
      ) as (keyof typeof keys)[];

      const { data: session, error } = await caller.supabase
        .from("order_attachment_uploads")
        .insert({
          order_id: data.orderId,
          item_id: data.itemId,
          purpose: art ? "art" : "reference",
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
      tickets.push({ sessionId: session["id"] as string, uploads: signed });
    }
    return { ok: true, tickets };
  });

/** `image/webp; charset=x` → `image/webp`. */
const baseType = (contentType: string) => (contentType.split(";")[0] ?? "").trim().toLowerCase();

const sha256 = async (buffer: ArrayBuffer) => {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

type SessionKeys = { id: string; storage_key: string; thumb_key: string; display_key: string };

/** Drops a session's objects (best effort) and marks the session rejected. */
const discard = async (caller: Caller, session: SessionKeys, message: string) => {
  await mediaServerStorage(caller).remove([
    session.storage_key,
    session.thumb_key,
    session.display_key,
  ]);
  await caller.supabase.rpc("reject_order_upload", { p_session: session.id });
  return { ok: false, message } as const;
};

/**
 * Step 3: the server downloads what was uploaded and checks the real content (not the declared
 * type), the size and the pixel limit; only then is the file attached. Repeating it is safe.
 */
export const confirmOrderAttachment = createServerFn({ method: "POST" })
  .validator(confirmOrderUploadSchema)
  .handler(async ({ data }): Promise<Result<OrderAttachmentOutcome>> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { data: session } = await caller.supabase
      .from("order_attachment_uploads")
      .select("id, storage_key, thumb_key, display_key, mime, size_bytes, status")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!session) return { ok: false, message: "Sessão de upload não encontrada." };

    const target: SessionKeys = {
      id: session["id"] as string,
      storage_key: session["storage_key"] as string,
      thumb_key: session["thumb_key"] as string,
      display_key: session["display_key"] as string,
    };
    const mime = String(session["mime"]);

    if (session["status"] !== "confirmed") {
      if (session["status"] !== "pending") {
        return { ok: false, message: "Este upload não é mais válido. Envie o arquivo de novo." };
      }

      const storage = mediaServerStorage(caller);
      // Measure before reading: the bucket may not limit sizes, and a huge object must never be
      // pulled into memory.
      const info = await storage.stat(target.storage_key);
      if (!info) {
        return { ok: false, message: "O arquivo não chegou ao armazenamento. Tente de novo." };
      }
      if (info.size > maxBytesFor(mime) || info.size !== Number(session["size_bytes"])) {
        return discard(caller, target, "O tamanho do arquivo não corresponde ao esperado.");
      }
      if (info.contentType !== null && baseType(info.contentType) !== mime) {
        return discard(caller, target, "O tipo do arquivo não corresponde ao esperado.");
      }

      let extraBytes = 0;
      if (!isDocumentMime(mime)) {
        for (const key of [target.thumb_key, target.display_key]) {
          const copy = await storage.stat(key);
          extraBytes += copy?.size ?? 0;
          if (copy && copy.size > MAX_DERIVATIVE_BYTES) {
            return discard(caller, target, "Uma das cópias reduzidas excede o limite de tamanho.");
          }
          if (
            copy &&
            copy.contentType !== null &&
            !baseType(copy.contentType).startsWith("image/")
          ) {
            return discard(caller, target, "Uma das cópias reduzidas não é uma imagem.");
          }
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
      if (isDocumentMime(mime)) {
        if (!inspectPdf(bytes)) return discard(caller, target, "O arquivo não é um PDF válido.");
      } else {
        const image = inspectImage(bytes);
        if (!image || image.mime !== mime) {
          return discard(caller, target, "O arquivo não é uma imagem JPEG, PNG ou WebP válida.");
        }
        if (image.width * image.height > MAX_PIXELS) {
          return discard(caller, target, "A imagem excede o limite de 40 milhões de píxeis.");
        }
        width = image.width;
        height = image.height;
      }

      const file = {
        p_session: data.sessionId,
        p_checksum: await sha256(buffer),
        p_size: blob.size,
        p_width: width,
        p_height: height,
        p_extra_bytes: extraBytes,
      };
      const { data: outcome, error } =
        data.purpose === "art"
          ? await caller.supabase.rpc("finalize_order_art", file)
          : await caller.supabase.rpc("finalize_order_attachment", {
              ...file,
              p_title: data.title ?? null,
              p_note: data.note ?? null,
            });
      if (error) {
        // The file was valid but cannot be attached (full order, closed order): free the objects.
        await discard(caller, target, "");
        return fail(error, "Não foi possível concluir o upload.");
      }
      return { ok: true, ...(outcome as OrderAttachmentOutcome) };
    }

    // Already confirmed: return the same outcome.
    const again = {
      p_session: data.sessionId,
      p_checksum: "",
      p_size: 1,
      p_width: null,
      p_height: null,
      p_extra_bytes: 0,
    };
    const { data: outcome, error } =
      data.purpose === "art"
        ? await caller.supabase.rpc("finalize_order_art", again)
        : await caller.supabase.rpc("finalize_order_attachment", {
            ...again,
            p_title: null,
            p_note: null,
          });
    if (error) return fail(error, "Não foi possível concluir o upload.");
    return { ok: true, ...(outcome as OrderAttachmentOutcome) };
  });

/** Cancels an upload that was not confirmed: removes its objects and closes the session. */
export const cancelOrderAttachmentUpload = createServerFn({ method: "POST" })
  .validator(orderUploadSessionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { data: session } = await caller.supabase
      .from("order_attachment_uploads")
      .select("id, storage_key, thumb_key, display_key, status")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (!session || session["status"] !== "pending") return { ok: true };

    await discard(
      caller,
      {
        id: session["id"] as string,
        storage_key: session["storage_key"] as string,
        thumb_key: session["thumb_key"] as string,
        display_key: session["display_key"] as string,
      },
      "",
    );
    return { ok: true };
  });

export const updateOrderAttachment = createServerFn({ method: "POST" })
  .validator(updateOrderAttachmentSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("update_order_attachment", {
      p_id: data.id,
      p_title: data.title,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível salvar.");
    return { ok: true };
  });

/** The file stays in storage; once the order is confirmed a reason is required. */
export const removeOrderAttachment = createServerFn({ method: "POST" })
  .validator(removeOrderAttachmentSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("remove_order_attachment", {
      p_id: data.id,
      p_reason: data.reason ?? null,
    });
    if (error) return fail(error, "Não foi possível remover o arquivo.");
    return { ok: true };
  });

/** Links to references kept elsewhere. Needs `orders.view`. */
export const listOrderReferenceLinks = createServerFn({ method: "GET" })
  .validator(orderRefSchema)
  .handler(async ({ data }): Promise<Result<{ links: OrderReferenceLink[] }>> => {
    const caller = await requireActionServer("orders.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("order_reference_links")
      .select("id, title, url, note, created_at, source")
      .eq("order_id", data.orderId)
      .order("created_at");
    if (error) return fail(error, "Não foi possível carregar os links.");
    return {
      ok: true,
      links: (rows ?? []).map((row) => ({
        id: row["id"] as string,
        title: row["title"] as string,
        url: row["url"] as string,
        note: row["note"] as string | null,
        createdAt: row["created_at"] as string,
        source: row["source"] as "team" | "customer",
      })),
    };
  });

export const addOrderReferenceLink = createServerFn({ method: "POST" })
  .validator(addOrderReferenceLinkSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("add_order_reference_link", {
      p_order: data.orderId,
      p_title: data.title,
      p_url: data.url,
      p_note: data.note ?? null,
    });
    if (error) return fail(error, "Não foi possível adicionar o link.");
    return { ok: true };
  });

export const removeOrderReferenceLink = createServerFn({ method: "POST" })
  .validator(removeOrderReferenceLinkSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("orders.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("remove_order_reference_link", { p_id: data.id });
    if (error) return fail(error, "Não foi possível remover o link.");
    return { ok: true };
  });
