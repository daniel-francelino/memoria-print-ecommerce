import { useCallback, useRef, useState } from "react";

import {
  MEDIA_MIME_TYPES,
  formatBytes,
  isDocumentMime,
  maxBytesFor,
  type MediaMime,
} from "@/lib/shared/media/limits";
import { makeDerivative } from "@/lib/shared/media/resize";
import type { UploadTicket } from "@/lib/shared/media/types";
import {
  cancelPortalUpload,
  confirmPortalUpload,
  createPortalUploads,
} from "@/lib/erp/orders/portal-references.functions";
import {
  PORTAL_MAX_FILES_PER_SEND,
  portalReferenceFailure,
} from "@/lib/erp/orders/portal-references-types";
import { mediaBrowserStorage } from "@/lib/shared/storage";

export type PortalUploadItem = {
  id: number;
  file: File;
  status: "queued" | "uploading" | "done" | "failed";
  error: string | null;
};

const CONCURRENCY = 2;

const validate = (file: File) => {
  if (!(MEDIA_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "Formato não aceito. Use JPEG, PNG, WebP ou PDF.";
  }
  if (file.size > maxBytesFor(file.type)) {
    return `O arquivo tem ${formatBytes(file.size)} e o limite é ${formatBytes(maxBytesFor(file.type))}.`;
  }
  if (file.size === 0) return "O arquivo está vazio.";
  return null;
};

/**
 * Sends reference files from the tracking page straight to the bucket: the server opens a session and
 * signs the addresses, the browser uploads the original (plus a thumbnail and a display copy for
 * images), and the server checks the real content before the file shows up. Files that failed can be
 * tried again on their own; the ones that went through are never sent twice.
 */
export const usePortalReferenceUpload = (token: string) => {
  const [items, setItems] = useState<PortalUploadItem[]>([]);
  const nextId = useRef(1);
  const running = useRef(false);

  const patch = useCallback((id: number, change: Partial<PortalUploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  /** Adds files to the list (invalid ones are listed as failed, with the reason). */
  const add = useCallback((files: File[]) => {
    setItems((current) => {
      const accepted = files.slice(0, Math.max(0, PORTAL_MAX_FILES_PER_SEND - current.length));
      return [
        ...current,
        ...accepted.map((file): PortalUploadItem => {
          const error = validate(file);
          return { id: nextId.current++, file, status: error ? "failed" : "queued", error };
        }),
      ];
    });
  }, []);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const uploadOne = useCallback(
    async (item: PortalUploadItem, ticket: UploadTicket) => {
      const storage = mediaBrowserStorage();
      try {
        const isDocument = isDocumentMime(item.file.type);
        const [thumb, display] = isDocument
          ? [null, null]
          : await Promise.all([makeDerivative(item.file, 400), makeDerivative(item.file, 1600)]);

        const sent = await storage.upload(ticket.uploads.original, item.file, item.file.type);
        if (!sent) throw new Error("Não foi possível enviar o arquivo.");

        // Copies are optional: without them the original is shown.
        if (thumb && ticket.uploads.thumb) {
          await storage.upload(ticket.uploads.thumb, thumb, thumb.type || "image/webp");
        }
        if (display && ticket.uploads.display) {
          await storage.upload(ticket.uploads.display, display, display.type || "image/webp");
        }

        const confirmed = await confirmPortalUpload({
          data: { token, sessionId: ticket.sessionId },
        });
        if (confirmed.state !== "ok") {
          throw new Error(
            confirmed.message ??
              portalReferenceFailure[confirmed.state as keyof typeof portalReferenceFailure],
          );
        }
        patch(item.id, { status: "done", error: null });
      } catch (error) {
        void cancelPortalUpload({ data: { token, sessionId: ticket.sessionId } });
        patch(item.id, {
          status: "failed",
          error: error instanceof Error ? error.message : "O envio falhou.",
        });
      }
    },
    [token, patch],
  );

  /** Sends every queued file. Returns how many were attached. */
  const start = useCallback(async () => {
    if (running.current) return 0;
    running.current = true;
    try {
      const queued = await new Promise<PortalUploadItem[]>((resolve) =>
        setItems((current) => {
          resolve(current.filter((item) => item.status === "queued"));
          return current.map((item) =>
            item.status === "queued" ? { ...item, status: "uploading" as const } : item,
          );
        }),
      );
      if (queued.length === 0) return 0;

      const sessions = await createPortalUploads({
        data: {
          token,
          files: queued.map((item) => ({
            name: item.file.name,
            mime: item.file.type as MediaMime,
            size: item.file.size,
          })),
        },
      });
      if (!sessions.ok) {
        for (const item of queued) patch(item.id, { status: "failed", error: sessions.message });
        return 0;
      }

      const queue = queued.map((item, index) => ({
        item,
        ticket: sessions.tickets[index] as UploadTicket,
      }));
      const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          await uploadOne(next.item, next.ticket);
        }
      });
      await Promise.all(workers);

      return await new Promise<number>((resolve) =>
        setItems((current) => {
          resolve(current.filter((item) => item.status === "done").length);
          return current;
        }),
      );
    } finally {
      running.current = false;
    }
  }, [token, patch, uploadOne]);

  /** Puts the failed files back in the queue (never the ones that already went through). */
  const retryFailed = useCallback(() => {
    setItems((current) =>
      current.map((item) =>
        item.status === "failed" && validate(item.file) === null
          ? { ...item, status: "queued" as const, error: null }
          : item,
      ),
    );
  }, []);

  return { items, add, remove, clear, start, retryFailed };
};
