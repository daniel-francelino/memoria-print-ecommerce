import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ImagePlus, Images, Star, Trash2 } from "lucide-react";
import { useState } from "react";

import { IconButton } from "@/components/shared/admin/icon-button";
import { MediaPicker } from "@/components/shared/media/media-picker";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Button } from "@/components/shared/ui/button";
import type { ProductGalleryDraft } from "@/hooks/erp/catalog/use-product-gallery";
import { MAX_PRODUCT_IMAGES } from "@/lib/shared/media/limits";
import type { GalleryImage } from "@/lib/shared/media/types";
import { cn } from "@/lib/shared/utils";

/**
 * Images of a product as a grid: drag a tile to reorder, star to make it the main one, bin to
 * remove. Edits stay in the draft until the product form is saved.
 */
export function ProductGalleryField({
  draft,
  canEdit,
  canPick,
  disabled,
}: {
  draft: ProductGalleryDraft;
  canEdit: boolean;
  canPick: boolean;
  disabled?: boolean | undefined;
}) {
  const [picking, setPicking] = useState(false);
  const { images } = draft;
  const locked = !canEdit || disabled;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) draft.reorder(String(active.id), String(over.id));
  }

  return (
    <section aria-labelledby="product-gallery" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="product-gallery" className="flex items-center gap-2 heading-card text-foreground">
            <Images className="size-5 text-muted-foreground" aria-hidden="true" />
            Imagens
          </h2>
          <p className="text-sm text-muted-foreground">
            Até {MAX_PRODUCT_IMAGES} imagens. Arraste para mudar a ordem; a principal representa o
            produto nas listas.
          </p>
        </div>
        {canEdit && canPick ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || images.length >= MAX_PRODUCT_IMAGES}
            onClick={() => setPicking(true)}
          >
            <ImagePlus aria-hidden="true" />
            Adicionar imagens
          </Button>
        ) : null}
      </div>

      {images.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
          Este produto ainda não tem imagens.
          {canEdit && !canPick ? " O seu perfil não inclui a biblioteca de mídia." : ""}
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext
            items={images.map((image) => image.versionId)}
            strategy={rectSortingStrategy}
          >
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {images.map((image, index) => (
                <GalleryTile
                  key={image.versionId}
                  image={image}
                  canEdit={canEdit}
                  locked={locked}
                  sortable={images.length > 1}
                  onMakePrimary={() => draft.setPrimary(index)}
                  onRemove={() => draft.remove(index)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <MediaPicker
        open={picking}
        onOpenChange={setPicking}
        max={MAX_PRODUCT_IMAGES - images.length}
        excludeVersionIds={images.map((image) => image.versionId)}
        title="Adicionar imagens ao produto"
        onConfirm={draft.add}
      />
    </section>
  );
}

function GalleryTile({
  image,
  canEdit,
  locked,
  sortable,
  onMakePrimary,
  onRemove,
}: {
  image: GalleryImage;
  canEdit: boolean;
  locked: boolean | undefined;
  sortable: boolean;
  onMakePrimary: () => void;
  onRemove: () => void;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: image.versionId, disabled: !canEdit || !sortable });
  const primary = image.role === "primary";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative", isDragging && "z-10")}
    >
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`${image.title}${primary ? " (principal)" : ""}. Arraste para reordenar.`}
        className={cn(
          "group relative aspect-square overflow-hidden rounded-lg border bg-background",
          canEdit && sortable && "cursor-grab touch-none active:cursor-grabbing",
          primary ? "border-argila" : "border-border",
          isDragging && "shadow-lg ring-2 ring-argila",
        )}
      >
        <MediaThumb url={image.thumbUrl} alt="" className="size-full" />

        {primary ? (
          <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-md bg-card/90 px-1.5 py-0.5 text-xs font-medium text-foreground shadow-sm">
            <Star className="size-3 fill-amarelo text-amarelo" aria-hidden /> Principal
          </span>
        ) : null}

        <span className="absolute inset-x-0 bottom-0 truncate bg-card/90 px-2 py-1 text-xs text-foreground">
          {image.title}
        </span>

        {canEdit ? (
          <div className="absolute right-1 top-1 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            {!primary ? (
              <IconButton
                variant="secondary"
                label="Tornar principal"
                icon={Star}
                disabled={locked}
                onClick={onMakePrimary}
              />
            ) : null}
            <IconButton
              variant="secondary"
              label="Remover imagem"
              icon={Trash2}
              destructive
              disabled={locked}
              onClick={onRemove}
            />
          </div>
        ) : null}
      </div>
    </li>
  );
}
