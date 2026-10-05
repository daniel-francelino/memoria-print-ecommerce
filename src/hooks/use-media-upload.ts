import { useCallback, useRef, useState } from "react";

import { MAX_FILE_BYTES, MAX_FILES_PER_UPLOAD, formatBytes, isImageMime } from "@/lib/media/limits";
import { cancelUpload, confirmUpload, createUploadSessions } from "@/lib/media/media.functions";
import { makeDerivative } from "@/lib/media/resize";
import type { UploadOutcome, UploadTicket } from "@/lib/media/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export type UploadItem = {
  id: number;
  file: File;
  status: "queued" | "uploading" | "done" | "failed";
  error: string | null;
  outcome: UploadOutcome | null;
};

const BUCKET = "media";
const CONCURRENCY = 3;

const validate = (file: File) => {
  if (!isImageMime(file.type)) return "Formato não aceite. Use JPEG, PNG ou WebP.";
  if (file.size > MAX_FILE_BYTES) {
    return `O ficheiro tem ${formatBytes(file.size)} e o limite é ${formatBytes(MAX_FILE_BYTES)}.`;
  }
  if (file.size === 0) return "O ficheiro está vazio.";
  return null;
};

/**
 * Uploads images straight to the private bucket in four steps: the server opens a session and
 * signs the paths, the browser uploads the original plus a thumbnail and a display copy, and the
 * server verifies the real content before the file joins the library. Failed files can be
 * retried on their own; files that succeeded are never uploaded again.
 */
export const useMediaUpload = () => {
  const [items, setItems] = useState<UploadItem[]>([]);
  const nextId = useRef(1);
  const running = useRef(false);

  const patch = useCallback((id: number, change: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  /** Adds files to the list (invalid ones are listed as failed, with the reason). */
  const add = useCallback((files: File[]) => {
    setItems((current) => {
      const accepted = files.slice(0, Math.max(0, MAX_FILES_PER_UPLOAD - current.length));
      const added = accepted.map((file): UploadItem => {
        const error = validate(file);
        return {
          id: nextId.current++,
          file,
          status: error ? "failed" : "queued",
          error,
          outcome: null,
        };
      });
      return [...current, ...added];
    });
  }, []);

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  async function uploadOne(item: UploadItem, ticket: UploadTicket) {
    const storage = getSupabaseBrowserClient().storage.from(BUCKET);

    try {
      const [thumb, display] = await Promise.all([
        makeDerivative(item.file, 400),
        makeDerivative(item.file, 1600),
      ]);

      const original = await storage.uploadToSignedUrl(
        ticket.uploads.original.path,
        ticket.uploads.original.token,
        item.file,
        { contentType: item.file.type },
      );
      if (original.error) throw new Error("Não foi possível enviar o ficheiro.");

      // Copies are optional: without them the original is shown.
      if (thumb) {
        await storage.uploadToSignedUrl(
          ticket.uploads.thumb.path,
          ticket.uploads.thumb.token,
          thumb,
          {
            contentType: thumb.type || "image/webp",
          },
        );
      }
      if (display) {
        await storage.uploadToSignedUrl(
          ticket.uploads.display.path,
          ticket.uploads.display.token,
          display,
          { contentType: display.type || "image/webp" },
        );
      }

      const confirmed = await confirmUpload({ data: { sessionId: ticket.sessionId } });
      if (!confirmed.ok) throw new Error(confirmed.message);

      patch(item.id, {
        status: "done",
        error: null,
        outcome: {
          assetId: confirmed.assetId,
          versionId: confirmed.versionId,
          reused: confirmed.reused,
        },
      });
    } catch (error) {
      void cancelUpload({ data: { sessionId: ticket.sessionId } });
      patch(item.id, {
        status: "failed",
        error: error instanceof Error ? error.message : "O upload falhou.",
      });
    }
  }

  /** Uploads every queued file. Returns the outcomes of the files that succeeded. */
  const start = useCallback(async () => {
    if (running.current) return [];
    running.current = true;

    try {
      const queued = await new Promise<UploadItem[]>((resolve) =>
        setItems((current) => {
          resolve(current.filter((item) => item.status === "queued"));
          return current.map((item) =>
            item.status === "queued" ? { ...item, status: "uploading" as const } : item,
          );
        }),
      );
      if (queued.length === 0) return [];

      const sessions = await createUploadSessions({
        data: {
          files: queued.map((item) => ({
            name: item.file.name,
            mime: item.file.type as "image/jpeg" | "image/png" | "image/webp",
            size: item.file.size,
          })),
        },
      });

      if (!sessions.ok) {
        for (const item of queued) patch(item.id, { status: "failed", error: sessions.message });
        return [];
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
    } finally {
      running.current = false;
    }

    return new Promise<UploadOutcome[]>((resolve) =>
      setItems((current) => {
        resolve(current.flatMap((item) => (item.outcome ? [item.outcome] : [])));
        return current;
      }),
    );
  }, [patch]);

  /** Puts the failed files back in the queue (never the ones that already succeeded). */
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
