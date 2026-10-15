import { DragOverlay, useDraggable, useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";

import { folderDropId, assetDragId } from "@/lib/shared/media/dnd-ids";
import { isDocumentVersion, type MediaItem } from "@/lib/shared/media/types";
import { cn } from "@/lib/shared/utils";

import { MediaThumb } from "./media-thumb";

/** Makes an image card draggable (pointer and touch; keyboard users have «Mover para…»). */
export function DraggableAsset({
  assetId,
  disabled,
  children,
}: {
  assetId: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: assetDragId(assetId),
    disabled: disabled ?? false,
  });
  return (
    <div ref={setNodeRef} {...listeners} className={cn(isDragging && "opacity-40")}>
      {children}
    </div>
  );
}

/** A folder (or breadcrumb) that images can be dropped on; highlights while one hovers it. */
export function FolderDropZone({
  folderId,
  className,
  children,
}: {
  folderId: string | null;
  className?: string;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: folderDropId(folderId) });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-xl transition-shadow",
        isOver && "ring-2 ring-primary ring-offset-2",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** What follows the pointer while dragging: the file, with a counter when several go along. */
export function MediaDragOverlay({
  dragging,
}: {
  dragging: { ids: string[]; item: MediaItem } | null;
}) {
  return (
    <DragOverlay dropAnimation={null}>
      {dragging ? (
        <div className="relative size-24 overflow-hidden rounded-lg border border-border bg-card shadow-lg">
          <MediaThumb
            url={dragging.item.version?.thumbUrl}
            alt=""
            document={isDocumentVersion(dragging.item.version)}
            className="size-full"
          />
          {dragging.ids.length > 1 ? (
            <span className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
              {dragging.ids.length}
            </span>
          ) : null}
        </div>
      ) : null}
    </DragOverlay>
  );
}
