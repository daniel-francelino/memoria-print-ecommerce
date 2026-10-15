import { useCallback, useMemo, useRef, useState } from "react";
import {
  MAX_FILES_PER_UPLOAD,
  formatBytes,
  isDocumentMime,
  maxBytesFor,
  mimesForKinds,
  MediaKind,
  type MediaMime,
} from "@/lib/shared/media/limits";
import {
  cancelUpload,
  confirmUpload,
  createUploadSessions,
} from "@/lib/shared/media/media.functions";
import { makeDerivative } from "@/lib/shared/media/resize";
import type { UploadOutcome, UploadTicket } from "@/lib/shared/media/types";
import { mediaBrowserStorage } from "@/lib/shared/storage";

export type UploadItem = {
  id: number;
  file: File;
  status: "queued" | "uploading" | "done" | "failed";
  error: string | null;
  outcome: UploadOutcome | null;
};

const CONCURRENCY = 3;

const validate = (file: File, allowed: string[]) => {
  if (!allowed.includes(file.type)) {
    return allowed.includes("application/pdf")
      ? "Formato não aceite. Use JPEG, PNG, WebP ou PDF."
      : "Formato não aceite. Use JPEG, PNG ou WebP.";
  }
  if (file.size > maxBytesFor(file.type)) {
    return `O arquivo tem ${formatBytes(file.size)} e o limite é ${formatBytes(maxBytesFor(file.type))}.`;
  }
  if (file.size === 0) return "O arquivo está vazio.";
  return null;
};

export const useMediaUpload = (
  kinds: readonly MediaKind[] = [MediaKind.Image, MediaKind.Document],
) => {
  const kindsKey = kinds.join(",");
  const allowed = useMemo(() => mimesForKinds(kindsKey.split(",") as MediaKind[]), [kindsKey]);
  const [items, setItems] = useState<UploadItem[]>([]);
  const nextId = useRef(1);
  const running = useRef(false);

  const patch = useCallback((id: number, change: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));
  }, []);

  const add = useCallback(
    (files: File[]) => {
      setItems((current) => {
        const accepted = files.slice(0, Math.max(0, MAX_FILES_PER_UPLOAD - current.length));
        const added = accepted.map((file): UploadItem => {
          const error = validate(file, allowed);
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
    },
    [allowed],
  );

  const remove = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const uploadOne = useCallback(
    async (item: UploadItem, ticket: UploadTicket) => {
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

        const confirmed = await confirmUpload({ data: { sessionId: ticket.sessionId } });
        if (!confirmed.ok) throw new Error(confirmed.message);

        patch(item.id, {
          status: "done",
          error: null,
          outcome: {
            assetId: confirmed.assetId,
            versionId: confirmed.versionId,
            reused: confirmed.reused,
            title: confirmed.title,
          },
        });
      } catch (error) {
        void cancelUpload({ data: { sessionId: ticket.sessionId } });
        patch(item.id, {
          status: "failed",
          error: error instanceof Error ? error.message : "O upload falhou.",
        });
      }
    },
    [patch],
  );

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
            mime: item.file.type as MediaMime,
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
  }, [patch, uploadOne]);

  const retryFailed = useCallback(() => {
    setItems((current) =>
      current.map((item) =>
        item.status === "failed" && validate(item.file, allowed) === null
          ? { ...item, status: "queued" as const, error: null }
          : item,
      ),
    );
  }, [allowed]);

  return { items, add, remove, clear, start, retryFailed };
};
