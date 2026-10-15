import { useState } from "react";

import { MediaThumb } from "@/components/shared/media/media-thumb";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { cn } from "@/lib/shared/utils";

/**
 * A thumbnail that opens the same image large in a dialog. Without a url it is the plain
 * placeholder, so there is nothing to click.
 */
export function ZoomableThumb({
  url,
  title,
  className,
  buttonClassName,
}: {
  url: string | null | undefined;
  /** Name of what the picture shows: the dialog title and the button label. */
  title: string;
  className: string;
  /** Extra classes for the clickable wrapper (e.g. `w-full` to fill its column). */
  buttonClassName?: string | undefined;
}) {
  const [open, setOpen] = useState(false);

  if (!url) return <MediaThumb url={url} alt="" className={className} />;

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        aria-label={`Ampliar imagem de ${title}`}
        className={cn(
          "block shrink-0 cursor-zoom-in rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          buttonClassName,
        )}
      >
        <MediaThumb url={url} alt="" className={className} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="truncate pr-6">{title}</DialogTitle>
            <DialogDescription className="sr-only">Imagem ampliada.</DialogDescription>
          </DialogHeader>
          <MediaThumb
            url={url}
            alt={title}
            fit="contain"
            className="max-h-[70vh] w-full rounded-lg"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
