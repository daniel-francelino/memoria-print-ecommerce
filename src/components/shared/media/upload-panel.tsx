import { CheckCircle2, CircleAlert, Loader2, Upload, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/shared/ui/button";
import { useFileDrop } from "@/hooks/shared/media/use-file-drop";
import { useMediaUpload, type UploadItem } from "@/hooks/shared/media/use-media-upload";
import {
  MAX_DOCUMENT_BYTES,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_BYTES,
  formatBytes,
  mimesForKinds,
  MediaKind,
} from "@/lib/shared/media/limits";
import type { UploadOutcome } from "@/lib/shared/media/types";

/** Name of a file without its extension, for comparing with the title it was saved with. */
const baseName = (name: string) =>
  name
    .replace(/\.[A-Za-z0-9]{2,5}$/, "")
    .trim()
    .toLowerCase();

/** What to say about a file that was uploaded: renamed when its name was already in the library. */
const doneText = (item: UploadItem) => {
  const title = item.outcome?.title;
  if (title && title.toLowerCase() !== baseName(item.file.name).slice(0, 120)) {
    return `Já havia um arquivo com este nome: salvo como «${title}»`;
  }
  return "Enviado";
};

/**
 * File chooser + upload list with the state of each file. Calls `onUploaded` with the files
 * that made it to the library.
 */
export function UploadPanel({
  onUploaded,
  onBusyChange,
  kinds = [MediaKind.Image, MediaKind.Document],
  initialFiles,
}: {
  onUploaded: (outcomes: UploadOutcome[]) => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  /** What can be uploaded: images, documents (PDF) or both. */
  kinds?: readonly MediaKind[];
  /** Files already chosen (for example dropped on the library): added and uploaded at once. */
  initialFiles?: File[] | undefined;
}) {
  const upload = useMediaUpload(kinds);
  const withDocuments = kinds.includes(MediaKind.Document);
  const input = useRef<HTMLInputElement>(null);

  const queued = upload.items.filter((item) => item.status === "queued");
  const failed = upload.items.filter((item) => item.status === "failed");
  const busy = upload.items.some((item) => item.status === "uploading");
  const allDone = upload.items.length > 0 && upload.items.every((item) => item.status === "done");

  async function run() {
    onBusyChange?.(true);
    try {
      const outcomes = await upload.start();
      if (outcomes.length > 0) await onUploaded(outcomes);
    } finally {
      onBusyChange?.(false);
    }
  }

  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initialFiles || initialFiles.length === 0) return;
    started.current = true;
    upload.add(initialFiles);
    // Let the list settle, then upload what is valid.
    window.setTimeout(() => void run(), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drop = useFileDrop({
    onFiles: (files) => upload.add(files),
    disabled: busy || upload.items.length >= MAX_FILES_PER_UPLOAD,
  });

  return (
    <div className="space-y-4">
      <div
        {...drop.handlers}
        className={`rounded-lg border border-dashed bg-background p-6 text-center transition-colors ${drop.active ? "border-primary bg-accent" : "border-border"}`}
      >
        <Upload className="mx-auto size-8 text-muted-foreground" aria-hidden />
        <p className="mt-2 text-sm text-foreground">
          {withDocuments
            ? "Largue aqui as imagens ou os PDF, ou escolha-os"
            : "Largue aqui as imagens, ou escolha-as"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {withDocuments
            ? `JPEG, PNG, WebP ou PDF, até ${formatBytes(Math.max(MAX_FILE_BYTES, MAX_DOCUMENT_BYTES))} cada.`
            : `JPEG, PNG ou WebP, até ${formatBytes(MAX_FILE_BYTES)} cada.`}{" "}
          {MAX_FILES_PER_UPLOAD} de cada vez.
        </p>
        <input
          ref={input}
          type="file"
          multiple
          accept={mimesForKinds(kinds).join(",")}
          className="sr-only"
          id="media-file-input"
          onChange={(event) => {
            upload.add(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          disabled={busy || upload.items.length >= MAX_FILES_PER_UPLOAD}
          onClick={() => input.current?.click()}
        >
          Escolher arquivos
        </Button>
      </div>

      {upload.items.length > 0 ? (
        <ul className="space-y-2" aria-live="polite">
          {upload.items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                {item.status === "uploading" ? (
                  <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                ) : item.status === "done" ? (
                  <CheckCircle2 className="size-4 shrink-0 text-cacto" aria-hidden />
                ) : item.status === "failed" ? (
                  <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden />
                ) : null}
                <span className="min-w-0">
                  <span className="block truncate text-foreground">{item.file.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {item.status === "queued" &&
                      `Pronto carregando · ${formatBytes(item.file.size)}`}
                    {item.status === "uploading" && "Carregando e a verificar…"}
                    {item.status === "done" && doneText(item)}
                    {item.status === "failed" && (item.error ?? "Falhou")}
                  </span>
                </span>
              </span>
              {item.status !== "uploading" && item.status !== "done" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${item.file.name} da lista`}
                  onClick={() => upload.remove(item.id)}
                >
                  <X />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {queued.length > 0 ? (
          <Button type="button" disabled={busy} onClick={() => void run()}>
            {busy
              ? "Carregando…"
              : queued.length === 1
                ? "Enviar 1 arquivo"
                : `Enviar ${queued.length} arquivos`}
          </Button>
        ) : null}
        {failed.some((item) => item.status === "failed") && !busy ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              upload.retryFailed();
              window.setTimeout(() => void run(), 0);
            }}
          >
            Repetir os que falharam
          </Button>
        ) : null}
        {allDone ? (
          <Button type="button" variant="outline" onClick={upload.clear}>
            Limpar lista
          </Button>
        ) : null}
      </div>
    </div>
  );
}
