import { useRouter } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Star } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { saveProductGallery } from "@/lib/media/links.functions";
import { MAX_PRODUCT_IMAGES } from "@/lib/media/limits";
import type { GalleryImage, MediaItem } from "@/lib/media/types";

import { MediaPicker } from "./media-picker";
import { MediaThumb } from "./media-thumb";

const sameGallery = (a: GalleryImage[], b: GalleryImage[]) =>
  a.length === b.length &&
  a.every(
    (image, index) =>
      image.versionId === b[index]?.versionId &&
      image.role === b[index]?.role &&
      image.alt === b[index]?.alt &&
      image.caption === b[index]?.caption,
  );

/** Keeps exactly one primary image (the first one if the primary was removed). */
const withPrimary = (images: GalleryImage[]) => {
  if (images.length === 0) return images;
  const primary = images.find((image) => image.role === "primary") ?? images[0];
  return images.map((image) => ({
    ...image,
    role: image === primary ? ("primary" as const) : ("gallery" as const),
  }));
};

/**
 * Gallery of a product: add images from the library, choose the main one, reorder (buttons
 * work with the keyboard), write the alternative text and save everything together.
 */
export function ProductGallery({
  productId,
  initial,
  canEdit,
  canPick,
}: {
  productId: string;
  initial: GalleryImage[];
  canEdit: boolean;
  canPick: boolean;
}) {
  const router = useRouter();
  const [images, setImages] = useState(initial);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = !sameGallery(images, initial);
  useUnsavedChanges(dirty);

  const edit = (index: number, change: Partial<GalleryImage>) =>
    setImages((current) =>
      current.map((image, position) => (position === index ? { ...image, ...change } : image)),
    );

  const move = (index: number, direction: -1 | 1) =>
    setImages((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target] as GalleryImage, next[index] as GalleryImage];
      return next;
    });

  function add(items: MediaItem[]) {
    setImages((current) =>
      withPrimary([
        ...current,
        ...items.flatMap((item): GalleryImage[] =>
          item.version
            ? [
                {
                  versionId: item.version.id,
                  assetId: item.id,
                  title: item.title,
                  role: "gallery",
                  alt: "",
                  caption: "",
                  width: item.version.width,
                  height: item.version.height,
                  thumbUrl: item.version.thumbUrl,
                  displayUrl: item.version.displayUrl,
                },
              ]
            : [],
        ),
      ]),
    );
  }

  async function save() {
    setError(null);
    setBusy(true);
    const result = await saveProductGallery({
      data: {
        productId,
        items: images.map((image) => ({
          versionId: image.versionId,
          role: image.role,
          alt: image.alt,
          caption: image.caption,
        })),
      },
    });
    setBusy(false);

    // On failure the gallery stays exactly as the user left it.
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Galeria guardada.");
    await router.invalidate();
  }

  return (
    <section aria-labelledby="product-gallery" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="product-gallery" className="font-display text-xl text-foreground">
            Imagens
          </h2>
          <p className="text-sm text-muted-foreground">
            Até {MAX_PRODUCT_IMAGES} imagens. A principal é a que representa o produto nas listas.
          </p>
        </div>
        {canEdit && canPick && images.length < MAX_PRODUCT_IMAGES ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => setPicking(true)}>
            Adicionar imagens
          </Button>
        ) : null}
      </div>

      {images.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Este produto ainda não tem imagens.
          {canEdit && !canPick ? " O seu perfil não inclui a biblioteca multimédia." : ""}
        </p>
      ) : (
        <ul className="space-y-3">
          {images.map((image, index) => (
            <li
              key={image.versionId}
              className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row"
            >
              <MediaThumb
                url={image.thumbUrl}
                alt=""
                className="aspect-square w-full shrink-0 rounded-lg sm:w-28"
              />

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">
                    {image.title}
                  </span>
                  {image.role === "primary" ? (
                    <Badge variant="secondary">
                      <Star className="mr-1 size-3" aria-hidden /> Principal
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
                    disabled={!canEdit || busy}
                    onChange={(event) => edit(index, { alt: event.target.value })}
                  />
                </div>

                {canEdit ? (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Subir ${image.title}`}
                      disabled={index === 0 || busy}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Descer ${image.title}`}
                      disabled={index === images.length - 1 || busy}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown />
                    </Button>
                    {image.role !== "primary" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          setImages((current) =>
                            current.map((item, position) => ({
                              ...item,
                              role: position === index ? "primary" : "gallery",
                            })),
                          )
                        }
                      >
                        Tornar principal
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        setImages((current) =>
                          withPrimary(current.filter((_, position) => position !== index)),
                        )
                      }
                    >
                      Retirar
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <FormError message={error} />

      {canEdit && dirty ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={busy} onClick={() => void save()}>
            {busy ? "A guardar…" : "Guardar galeria"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setImages(initial)}
          >
            Descartar alterações
          </Button>
          <span className="text-xs text-muted-foreground">Alterações por guardar</span>
        </div>
      ) : null}

      <MediaPicker
        open={picking}
        onOpenChange={setPicking}
        max={MAX_PRODUCT_IMAGES - images.length}
        excludeVersionIds={images.map((image) => image.versionId)}
        title="Adicionar imagens ao produto"
        onConfirm={add}
      />
    </section>
  );
}
