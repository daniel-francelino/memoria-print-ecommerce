import { Eye, ExternalLink } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { formatBytes } from "@/lib/shared/media/limits";
import { isDocumentVersion, type MediaItem } from "@/lib/shared/media/types";

import { MediaThumb } from "./media-thumb";

/**
 * A file shown large, to see it properly without leaving the library: an image fitted to the
 * window, a PDF in place. «Ver detalhes» opens the file's own page.
 */
export function MediaPreviewDialog({
  item,
  onClose,
  onDetails,
}: {
  item: MediaItem | null;
  onClose: () => void;
  onDetails: (item: MediaItem) => void;
}) {
  const version = item?.version ?? null;
  const document = isDocumentVersion(version);
  const url = version?.displayUrl ?? null;

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-3 overflow-hidden">
        {item ? (
          <>
            <DialogHeader>
              <DialogTitle className="truncate pr-6">{item.title}</DialogTitle>
              <DialogDescription>
                {version
                  ? [
                      version.mime,
                      formatBytes(version.sizeBytes),
                      version.width && version.height
                        ? `${version.width} × ${version.height} px`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "Sem arquivo"}
              </DialogDescription>
            </DialogHeader>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {document && url ? (
                <iframe
                  src={url}
                  title={`Pré-visualização de ${item.title}`}
                  className="h-[68vh] w-full bg-muted"
                />
              ) : (
                <MediaThumb
                  url={url}
                  alt={item.title}
                  fit="contain"
                  document={document}
                  className="max-h-[68vh] w-full"
                />
              )}
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              {document && url ? (
                <Button asChild variant="outline">
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink aria-hidden="true" />
                    Abrir noutro separador
                  </a>
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Fechar
                </Button>
                <Button type="button" onClick={() => onDetails(item)}>
                  <Eye aria-hidden="true" />
                  Ver detalhes
                </Button>
              </div>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
