import { useDraggable, useDroppable } from "@dnd-kit/core";
import type { ReactNode } from "react";

import { folderDropId, assetDragId } from "@/lib/media/dnd-ids";
import { cn } from "@/lib/utils";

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
