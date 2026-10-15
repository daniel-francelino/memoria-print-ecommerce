import { Link } from "@tanstack/react-router";
import { Check, Plus } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { formatBytes } from "@/lib/shared/media/limits";
import {
  isDocumentVersion,
  mediaStatusLabels,
  type MediaItem,
  MediaStatus,
} from "@/lib/shared/media/types";
import { cn } from "@/lib/shared/utils";

import { MediaThumb } from "./media-thumb";
import { SharedBadge } from "./shared-badge";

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
  shared,
  collect,
  onOpen,
  menu,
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
  /** The file has an active share link (`expiresAt`: when it ends, or `null`). */
  shared?: { expiresAt: string | null } | undefined;
  /** Collecting into a virtual folder: a button adds this file to it. */
  collect?: { added: boolean; onAdd: () => void; busy: boolean } | undefined;
  /** Clicking the picture runs this (for example a preview) instead of opening the page. */
  onOpen?: (() => void) | undefined;
  /** Actions of the file, shown in the top right corner. */
  menu?: ReactNode;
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
            {note ?? (item.version ? formatBytes(item.version.sizeBytes) : "Sem arquivo")}
          </span>
          {link && item.status !== MediaStatus.Active ? (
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
    <div className="group relative">
      {link && onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Ver ${item.title}`}
          className={cn(
            frame,
            "w-full text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          {body}
        </button>
      ) : link ? (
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
      {shared ? (
        <SharedBadge expiresAt={shared.expiresAt} className="absolute bottom-14 left-2" />
      ) : null}
      {collect ? (
        <Button
          type="button"
          size="icon"
          variant={collect.added ? "secondary" : "default"}
          className={cn("absolute top-2 size-8 rounded-full", menu ? "right-12" : "right-2")}
          disabled={collect.added || collect.busy}
          aria-label={
            collect.added ? `${item.title} já está na pasta` : `Adicionar ${item.title} à pasta`
          }
          onClick={collect.onAdd}
        >
          {collect.added ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
        </Button>
      ) : null}
      {menu ? (
        // Only on hover or keyboard focus (and while its menu is open); always there on touch
        // screens, which have no hover.
        <div className="absolute right-2 top-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">
          {menu}
        </div>
      ) : null}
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
