import {
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import { toast } from "sonner";

import { parseAssetDrag, parseFolderDrop } from "@/lib/media/dnd-ids";
import { moveMedia } from "@/lib/media/media.functions";
import type { MediaFolder, MediaItem } from "@/lib/media/types";

/**
 * Drag images onto a folder (or a breadcrumb) to move them. Dragging a selected image takes the
 * whole selection along. Pass the result to `DndContext` and `MediaDragOverlay`.
 */
export function useMediaDragMove({
  items,
  selected,
  folders,
  currentFolderId,
  onMoved,
}: {
  items: MediaItem[];
  selected: string[];
  folders: MediaFolder[];
  currentFolderId: string | null;
  /** Runs after the move, to clear the selection and refresh the library. */
  onMoved: () => void | Promise<void>;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  const [dragging, setDragging] = useState<{ ids: string[]; item: MediaItem } | null>(null);

  function onDragStart({ active }: DragStartEvent) {
    const assetId = parseAssetDrag(String(active.id));
    const item = items.find((row) => row.id === assetId);
    if (!assetId || !item) return;
    setDragging({ ids: selected.includes(assetId) ? selected : [assetId], item });
  }

  async function onDragEnd({ over }: DragEndEvent) {
    const moving = dragging;
    setDragging(null);
    const target = over ? parseFolderDrop(String(over.id)) : undefined;
    if (!moving || target === undefined || target === currentFolderId) return;

    const result = await moveMedia({ data: { assetIds: moving.ids, folderId: target } });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const name = target ? (folders.find((folder) => folder.id === target)?.name ?? "") : "";
    const what =
      moving.ids.length === 1 ? "Ficheiro movido" : `${moving.ids.length} ficheiros movidos`;
    toast.success(`${what} para ${target ? `«${name}»` : "a raiz da biblioteca"}.`);
    await onMoved();
  }

  return {
    sensors,
    dragging,
    onDragStart,
    onDragEnd: (event: DragEndEvent) => void onDragEnd(event),
    onDragCancel: () => setDragging(null),
  };
}

export type MediaDragMove = ReturnType<typeof useMediaDragMove>;
