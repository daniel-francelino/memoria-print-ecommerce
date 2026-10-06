import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { formatBytes } from "@/lib/media/limits";
import { isDocumentVersion, mediaStatusLabels, type MediaItem } from "@/lib/media/types";
import { cn } from "@/lib/utils";

import { MediaThumb } from "./media-thumb";

/**
 * A file of the library as a card with a checkbox. In the library it opens the file; in a
 * chooser (`link={false}`) the whole card toggles the checkbox.
 */
export function MediaAssetCard({
  item,
  selected,
  onSelectedChange,
  selectable = true,
  disabled = false,
  note,
  link = true,
}: {
  item: MediaItem;
  selected: boolean;
  onSelectedChange: (checked: boolean) => void;
  /** Without it the card shows no checkbox (the user cannot select files). */
  selectable?: boolean;
  /** Cannot be selected (already used, or the maximum was reached). */
  disabled?: boolean;
  /** Replaces the file size under the title (for example «Já adicionada»). */
  note?: string;
  /** Opens the file's page on click; otherwise the card toggles its checkbox. */
  link?: boolean;
}) {
  const inputId = `asset-${item.id}`;
  const body: ReactNode = (
    <>
      <MediaThumb
        url={item.version?.thumbUrl}
        alt=""
        document={isDocumentVersion(item.version)}
        className="aspect-square w-full"
      />
      <span className="block space-y-0.5 px-2 py-1.5">
        <span className="block truncate text-sm text-foreground">{item.title}</span>
        <span className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
          <span className="truncate">
            {note ?? (item.version ? formatBytes(item.version.sizeBytes) : "Sem ficheiro")}
          </span>
          {link && item.status !== "active" ? (
            <Badge variant="outline">{mediaStatusLabels[item.status]}</Badge>
          ) : null}
        </span>
      </span>
    </>
  );

  const frame = cn(
    "block overflow-hidden rounded-lg border bg-card transition-colors",
    selected ? "border-primary ring-2 ring-primary" : "border-border",
  );

  return (
    <div className="relative">
      {link ? (
        <Link
          to="/admin/media/$assetId"
          params={{ assetId: item.id }}
          className={cn(
            frame,
            "hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          {body}
        </Link>
      ) : (
        <label
          htmlFor={inputId}
          className={cn(
            frame,
            disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-accent",
          )}
        >
          {body}
        </label>
      )}
      {selectable ? (
        <Checkbox
          id={inputId}
          className="absolute left-2 top-2 size-5 border-2 bg-background"
          checked={selected}
          disabled={disabled}
          onCheckedChange={(checked) => onSelectedChange(checked === true)}
          aria-label={`Selecionar ${item.title}`}
        />
      ) : null}
    </div>
  );
}
