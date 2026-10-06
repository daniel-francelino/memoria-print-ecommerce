import { ArrowDown, ArrowUp, ImagePlus, Star, X } from "lucide-react";
import { useState } from "react";

import { MediaPicker } from "@/components/media/media-picker";
import { MediaThumb } from "@/components/media/media-thumb";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProductGalleryDraft } from "@/hooks/use-product-gallery";
import { MAX_PRODUCT_IMAGES } from "@/lib/media/limits";

/** Images of a product: edits stay in the draft until the product form is saved. */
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

  return (
    <section aria-labelledby="product-gallery" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="product-gallery" className="font-display text-xl text-foreground">
            Imagens
          </h2>
          <p className="text-sm text-muted-foreground">
            Até {MAX_PRODUCT_IMAGES} imagens. A principal é a que representa o produto nas listas.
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
          {canEdit && !canPick ? " O seu perfil não inclui a biblioteca multimédia." : ""}
        </p>
      ) : (
        <ul className="space-y-2">
          {images.map((image, index) => (
            <li
              key={image.versionId}
              className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3 sm:flex-row"
            >
              <MediaThumb
                url={image.thumbUrl}
                alt=""
                className="aspect-square w-full shrink-0 rounded-lg sm:w-24"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">
                    {image.title}
                  </span>
                  {image.role === "primary" ? (
                    <Badge variant="secondary" className="gap-1">
                      <Star className="size-3" aria-hidden /> Principal
                    </Badge>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`gallery-alt-${image.versionId}`} className="text-xs">
                    Texto alternativo
                  </Label>
                  <Input
                    id={`gallery-alt-${image.versionId}`}
                    value={image.alt}
                    maxLength={200}
                    disabled={locked}
                    onChange={(event) => draft.edit(index, { alt: event.target.value })}
                  />
                </div>
                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Subir ${image.title}`}
                      disabled={index === 0 || locked}
                      onClick={() => draft.move(index, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Descer ${image.title}`}
                      disabled={index === images.length - 1 || locked}
                      onClick={() => draft.move(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    {image.role !== "primary" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={locked}
                        onClick={() => draft.setPrimary(index)}
                      >
                        <Star aria-hidden="true" />
                        Tornar principal
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={locked}
                      onClick={() => draft.remove(index)}
                    >
                      <X aria-hidden="true" />
                      Retirar
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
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
