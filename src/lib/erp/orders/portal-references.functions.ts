import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { inspectImage } from "@/lib/shared/media/image-info";
import {
  MAX_DERIVATIVE_BYTES,
  MAX_PIXELS,
  MEDIA_MIME_TYPES,
  isDocumentMime,
  maxBytesFor,
} from "@/lib/shared/media/limits";
import { inspectPdf } from "@/lib/shared/media/pdf-info";
import type { UploadTicket } from "@/lib/shared/media/types";
import { getSupabaseAnonClient } from "@/lib/shared/supabase/anon";
import { getPortalClient } from "@/lib/erp/orders/portal-session";
import { mediaPublicStorage } from "@/lib/shared/storage/server";
import type { ServerStorage } from "@/lib/shared/storage/types";

import {
  PORTAL_MAX_FILES_PER_SEND,
  type PortalReferenceAnswer,
  type PortalReferenceFile,
  type PortalReferenceLink,
  type PortalReferencesResult,
} from "./portal-references-types";

/**
 * What the customer can do with the references of the order from the tracking page. No session: the
 * database functions validate the secret code themselves, and the server signs links and checks the
 * uploaded files with the app's own credentials (so it needs the R2 storage).
 */

const id = z.string().uuid();
const token = z.string().min(16).max(128);
const SIGNED_SECONDS = 300;

const callPublic = async <T>(name: string, args: Record<string, unknown>) => {
  // The grant of this browser goes with the request, so the database knows the password was typed.
  const linkToken = args["p_token"];
  const client =
    typeof linkToken === "string" ? getPortalClient(linkToken) : getSupabaseAnonClient();
  const { data, error } = await client.rpc(name, args);
  if (error) {
    console.error(`[portal-references] ${name} failed:`, error.message);
    return null;
  }
  return data as T;
};

// Reading ------------------------------------------------------------------------

type RawFile = Omit<PortalReferenceFile, "thumbUrl" | "displayUrl" | "fileUrl"> & {
  thumbKey: string | null;
  displayKey: string | null;
  storageKey: string;
};
type RawReferences =
  | { state: "unavailable" }
  | {
      state: "ok";
      open: boolean;
      remaining: number;
      linksRemaining: number;
      files: RawFile[];
      links: PortalReferenceLink[];
    };

/** The references of the order, with links to the pictures good for 5 minutes. */
export const listPortalReferences = createServerFn({ method: "POST" })
  .validator(z.object({ token }))
  .handler(async ({ data }): Promise<PortalReferencesResult | null> => {
    const raw = await callPublic<RawReferences>("resolve_order_references", {
      p_token: data.token,
    });
    if (!raw) return null;
    if (raw.state !== "ok") return { state: "unavailable" };

    const storage = mediaPublicStorage();
    const keys = raw.files.flatMap((file) =>
      isDocumentMime(file.mime)
        ? [file.storageKey]
        : [file.thumbKey, file.displayKey, file.storageKey],
    );
    const links = storage
      ? await storage.signUrls(keys, SIGNED_SECONDS)
      : new Map<string, string>();
    const own = (key: string | null | undefined) => (key ? (links.get(key) ?? null) : null);

    return {
      state: "ok",
      open: raw.open,
      remaining: raw.remaining,
      linksRemaining: raw.linksRemaining,
      links: raw.links,
      files: raw.files.map((file): PortalReferenceFile => {
        const document = isDocumentMime(file.mime);
        const display = document ? null : (own(file.displayKey) ?? own(file.storageKey));
        return {
          id: file.id,
          title: file.title,
          note: file.note,
          source: file.source,
          mime: file.mime,
          sizeBytes: file.sizeBytes,
          createdAt: file.createdAt,
          displayUrl: display,
          thumbUrl: document ? null : (own(file.thumbKey) ?? display),
          fileUrl: own(file.storageKey),
        };
      }),
    };
  });

// Sending ------------------------------------------------------------------------

type Context = { state: "unavailable" | "closed" | "ok"; orderId?: string; remaining?: number };

const createSchema = z.object({
  token,
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        mime: z.enum(MEDIA_MIME_TYPES, {
          errorMap: () => ({ message: "Formato não aceite. Use JPEG, PNG, WebP ou PDF." }),
        }),
        size: z.number().int().min(1),
      }),
    )
    .min(1)
    .max(PORTAL_MAX_FILES_PER_SEND, `No máximo ${PORTAL_MAX_FILES_PER_SEND} arquivos de cada vez.`)
    .refine((files) => files.every((file) => file.size <= maxBytesFor(file.mime)), {
      message: "Um dos arquivos excede o limite de tamanho.",
    }),
});

export type PortalUploadResult =
  { ok: true; tickets: UploadTicket[] } | { ok: false; message: string };

/**
 * Step 1: checks that the order takes references and how many files fit, opens one session per file
 * with keys inside the folder of the order, and signs the upload addresses.
 */
export const createPortalUploads = createServerFn({ method: "POST" })
  .validator(createSchema)
  .handler(async ({ data }): Promise<PortalUploadResult> => {
    const storage = mediaPublicStorage();
    if (!storage) return { ok: false, message: "O envio de arquivos não está disponível agora." };

    const context = await callPublic<Context>("portal_upload_context", { p_token: data.token });
    if (!context || context.state === "unavailable") {
      return { ok: false, message: "Este link não está mais disponível." };
    }
    if (context.state === "closed" || !context.orderId) {
      return {
        ok: false,
        message:
          "Já começamos a produzir, então não dá mais para mudar as referências por aqui. Fale com a gente.",
      };
    }
    const remaining = context.remaining ?? 0;
    if (remaining < 1) {
      return {
        ok: false,
        message: "Já temos 5 arquivos. Para mandar mais, adicione um link com todos.",
      };
    }
    if (data.files.length > remaining) {
      return {
        ok: false,
        message: `Só cabem mais ${remaining} arquivo${remaining === 1 ? "" : "s"}. Para mandar mais, adicione um link com todos.`,
      };
    }

    const tickets: UploadTicket[] = [];
    for (const file of data.files) {
      const base = `orders/${context.orderId}/${crypto.randomUUID()}`;
      const keys = { original: base, thumb: `${base}-thumb`, display: `${base}-display` };
      const wanted = (
        isDocumentMime(file.mime) ? ["original"] : Object.keys(keys)
      ) as (keyof typeof keys)[];

      const opened = await callPublic<{ state: string; sessionId?: string }>("portal_open_upload", {
        p_token: data.token,
        p_storage_key: keys.original,
        p_thumb_key: keys.thumb,
        p_display_key: keys.display,
        p_mime: file.mime,
        p_size: file.size,
        p_name: file.name,
      });
      if (!opened || opened.state !== "ok" || !opened.sessionId) {
        return {
          ok: false,
          message:
            opened?.state === "rate_limited"
              ? "Muitos envios em pouco tempo. Tente de novo em alguns minutos."
              : "Não foi possível preparar o envio.",
        };
      }

      const signed = {} as UploadTicket["uploads"];
      for (const kind of wanted) {
        // The original is only accepted with the type declared for it; the copies are not typed.
        const target = await storage.createUploadTarget(
          keys[kind],
          kind === "original" ? file.mime : undefined,
        );
        if (!target) return { ok: false, message: "Não foi possível preparar o envio." };
        signed[kind] = target;
      }
      tickets.push({ sessionId: opened.sessionId, uploads: signed });
    }
    return { ok: true, tickets };
  });

/** `image/webp; charset=x` → `image/webp`. */
const baseType = (contentType: string) => (contentType.split(";")[0] ?? "").trim().toLowerCase();

const sha256 = async (buffer: ArrayBuffer) => {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

type SessionInfo = {
  state: string;
  status?: string;
  storageKey?: string;
  thumbKey?: string;
  displayKey?: string;
  mime?: string;
  size?: number;
};

/** Drops the objects of a session (best effort) and marks it rejected. */
const discard = async (
  storage: ServerStorage,
  tokenValue: string,
  sessionId: string,
  session: SessionInfo,
  message: string,
): Promise<PortalReferenceAnswer & { message: string }> => {
  await storage.remove([session.storageKey, session.thumbKey, session.displayKey]);
  await callPublic("portal_reject_upload", { p_token: tokenValue, p_session: sessionId });
  return { state: "invalid", message };
};

const confirmSchema = z.object({ token, sessionId: id });

export type PortalConfirmResult = { state: PortalReferenceAnswer["state"]; message?: string };

/**
 * Step 3: the server reads what was uploaded and checks its real content (not the declared type), the
 * size and the pixel limit. Only then is the file attached and shown. Repeating it is safe.
 */
export const confirmPortalUpload = createServerFn({ method: "POST" })
  .validator(confirmSchema)
  .handler(async ({ data }): Promise<PortalConfirmResult> => {
    const storage = mediaPublicStorage();
    if (!storage)
      return { state: "unavailable", message: "O envio de arquivos não está disponível agora." };

    const session = await callPublic<SessionInfo>("portal_upload_session", {
      p_token: data.token,
      p_session: data.sessionId,
    });
    if (!session || session.state !== "ok") return { state: "not_found" };
    if (session.status === "rejected" || session.status === "expired") {
      return { state: "invalid", message: "Este envio não vale mais. Envie o arquivo de novo." };
    }

    const mime = String(session.mime);
    const key = String(session.storageKey);
    const finalize = async (
      checksum: string,
      size: number,
      width: number | null,
      height: number | null,
      extra: number,
    ) =>
      callPublic<{ state: PortalReferenceAnswer["state"] }>("finalize_portal_attachment", {
        p_token: data.token,
        p_session: data.sessionId,
        p_checksum: checksum,
        p_size: size,
        p_width: width,
        p_height: height,
        p_extra_bytes: extra,
      });

    if (session.status === "confirmed") {
      const again = await finalize("", 1, null, null, 0);
      return { state: again?.state ?? "unavailable" };
    }

    // Measure before reading: the bucket may not limit sizes, and a huge object must never be pulled
    // into memory.
    const info = await storage.stat(key);
    if (!info) return { state: "invalid", message: "O arquivo não chegou. Tente de novo." };
    if (info.size > maxBytesFor(mime) || info.size !== Number(session.size)) {
      return discard(
        storage,
        data.token,
        data.sessionId,
        session,
        "O tamanho do arquivo não corresponde ao esperado.",
      );
    }
    if (info.contentType !== null && baseType(info.contentType) !== mime) {
      return discard(
        storage,
        data.token,
        data.sessionId,
        session,
        "O tipo do arquivo não corresponde ao esperado.",
      );
    }

    let extraBytes = 0;
    if (!isDocumentMime(mime)) {
      for (const copyKey of [session.thumbKey, session.displayKey]) {
        if (!copyKey) continue;
        const copy = await storage.stat(copyKey);
        extraBytes += copy?.size ?? 0;
        if (copy && copy.size > MAX_DERIVATIVE_BYTES) {
          return discard(
            storage,
            data.token,
            data.sessionId,
            session,
            "Uma das cópias reduzidas é grande demais.",
          );
        }
        if (copy && copy.contentType !== null && !baseType(copy.contentType).startsWith("image/")) {
          return discard(
            storage,
            data.token,
            data.sessionId,
            session,
            "Uma das cópias reduzidas não é uma imagem.",
          );
        }
      }
    }

    const blob = await storage.download(key);
    if (!blob) return { state: "invalid", message: "O arquivo não chegou. Tente de novo." };
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    // What the file really is decides, not what the browser declared.
    let width: number | null = null;
    let height: number | null = null;
    if (isDocumentMime(mime)) {
      if (!inspectPdf(bytes)) {
        return discard(
          storage,
          data.token,
          data.sessionId,
          session,
          "O arquivo não é um PDF válido.",
        );
      }
    } else {
      const image = inspectImage(bytes);
      if (!image || image.mime !== mime) {
        return discard(
          storage,
          data.token,
          data.sessionId,
          session,
          "O arquivo não é uma imagem JPEG, PNG ou WebP válida.",
        );
      }
      if (image.width * image.height > MAX_PIXELS) {
        return discard(storage, data.token, data.sessionId, session, "A imagem é grande demais.");
      }
      width = image.width;
      height = image.height;
    }

    const outcome = await finalize(await sha256(buffer), blob.size, width, height, extraBytes);
    if (!outcome) return { state: "unavailable" };
    if (outcome.state !== "ok") {
      // The file was valid but cannot be attached (the order is full or the work started): free it.
      await discard(storage, data.token, data.sessionId, session, "");
    }
    return { state: outcome.state };
  });

export const cancelPortalUpload = createServerFn({ method: "POST" })
  .validator(confirmSchema)
  .handler(async ({ data }): Promise<null> => {
    const storage = mediaPublicStorage();
    const session = await callPublic<SessionInfo>("portal_upload_session", {
      p_token: data.token,
      p_session: data.sessionId,
    });
    if (!storage || !session || session.state !== "ok" || session.status !== "pending") return null;
    await discard(storage, data.token, data.sessionId, session, "");
    return null;
  });

// Taking back and links -------------------------------------------------------------

const answer = async (name: string, args: Record<string, unknown>) =>
  (await callPublic<PortalReferenceAnswer>(name, args)) ?? { state: "unavailable" as const };

export const removePortalReference = createServerFn({ method: "POST" })
  .validator(z.object({ token, id }))
  .handler(async ({ data }): Promise<PortalReferenceAnswer> =>
    answer("portal_remove_attachment", { p_token: data.token, p_id: data.id }),
  );

export const addPortalReferenceLink = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token,
      title: z.string().trim().min(1, "Dê um nome ao link.").max(120),
      url: z
        .string()
        .trim()
        .max(500)
        .regex(/^https?:\/\/\S+$/i, "Indique um endereço que comece com http:// ou https://."),
    }),
  )
  .handler(async ({ data }): Promise<PortalReferenceAnswer> =>
    answer("portal_add_link", { p_token: data.token, p_title: data.title, p_url: data.url }),
  );

export const removePortalReferenceLink = createServerFn({ method: "POST" })
  .validator(z.object({ token, id }))
  .handler(async ({ data }): Promise<PortalReferenceAnswer> =>
    answer("portal_remove_link", { p_token: data.token, p_id: data.id }),
  );
