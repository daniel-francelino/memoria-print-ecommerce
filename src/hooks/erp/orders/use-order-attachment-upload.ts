import { useCallback, useRef, useState } from "react";
import {
  MAX_FILES_PER_UPLOAD,
  MEDIA_MIME_TYPES,
  formatBytes,
  isDocumentMime,
  maxBytesFor,
  type MediaMime,
} from "@/lib/shared/media/limits";
import { makeDerivative } from "@/lib/shared/media/resize";
import type { UploadTicket } from "@/lib/shared/media/types";
import {
  cancelOrderAttachmentUpload,
  confirmOrderAttachment,
  createOrderAttachmentUploads,
} from "@/lib/erp/orders/attachments.functions";
import { mediaBrowserStorage } from "@/lib/shared/storage";

export type OrderUploadItem = {
  id: number;
  file: File;
  status: "queued" | "uploading" | "done" | "failed";
  error: string | null;
};

const CONCURRENCY = 3;

const validate = (file: File) => {
  if (!(MEDIA_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "Formato não aceite. Use JPEG, PNG, WebP ou PDF.";
  }
  if (file.size > maxBytesFor(file.type)) {
    return `O arquivo tem ${formatBytes(file.size)} e o limite é ${formatBytes(maxBytesFor(file.type))}.`;
  }
  if (file.size === 0) return "O arquivo está vazio.";
  return null;
};

export const useOrderAttachmentUpload = (
  orderId: string,
  purpose: "reference" | "art" = "reference",
) => {
  const [items, setItems] = useState<OrderUploadItem[]>([]);
  const nextId = useRef(1);
  const running = useRef(false);

  const patch = useCallback((id: number, change: Partial<OrderUploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  const add = useCallback((files: File[]) => {
    setItems((current) => {
      const accepted = files.slice(0, Math.max(0, MAX_FILES_PER_UPLOAD - current.length));
      const added = accepted.map((file): OrderUploadItem => {
        const error = validate(file);
        return {
          id: nextId.current++,
          file,
          status: error ? "failed" : "queued",
          error,
        };
      });
      return [...current, ...added];
    });
  }, []);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const uploadOne = useCallback(
    async (item: OrderUploadItem, ticket: UploadTicket, note: string) => {
      const storage = mediaBrowserStorage();
      try {
        const isDocument = isDocumentMime(item.file.type);
        const [thumb, display] = isDocument
          ? [null, null]
          : await Promise.all([makeDerivative(item.file, 400), makeDerivative(item.file, 1600)]);

        const sent = await storage.upload(ticket.uploads.original, item.file, item.file.type);
        if (!sent) throw new Error("Não foi possível enviar o arquivo.");

        if (thumb && ticket.uploads.thumb) {
          await storage.upload(ticket.uploads.thumb, thumb, thumb.type || "image/webp");
        }
        if (display && ticket.uploads.display) {
          await storage.upload(ticket.uploads.display, display, display.type || "image/webp");
        }

        const confirmed = await confirmOrderAttachment({
          data: { sessionId: ticket.sessionId, purpose, ...(note ? { note } : {}) },
        });
        if (!confirmed.ok) throw new Error(confirmed.message);
        patch(item.id, { status: "done", error: null });
      } catch (error) {
        void cancelOrderAttachmentUpload({ data: { sessionId: ticket.sessionId } });
        patch(item.id, {
          status: "failed",
          error: error instanceof Error ? error.message : "O upload falhou.",
        });
      }
    },
    [patch, purpose],
  );

  const start = useCallback(
    async (itemId: string | null, note: string) => {
      if (running.current) return 0;
      running.current = true;
      let done = 0;

      try {
        const queued = await new Promise<OrderUploadItem[]>((resolve) =>
          setItems((current) => {
            resolve(current.filter((item) => item.status === "queued"));
            return current.map((item) =>
              item.status === "queued" ? { ...item, status: "uploading" as const } : item,
            );
          }),
        );
        if (queued.length === 0) return 0;

        const sessions = await createOrderAttachmentUploads({
          data: {
            orderId,
            itemId,
            purpose,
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
            await uploadOne(next.item, next.ticket, note);
          }
        });
        await Promise.all(workers);

        done = await new Promise<number>((resolve) =>
          setItems((current) => {
            resolve(current.filter((item) => item.status === "done").length);
            return current;
          }),
        );
      } finally {
        running.current = false;
      }
      return done;
    },
    [orderId, patch, purpose, uploadOne],
  );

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
