import { useEffect, useState } from "react";

import type { GalleryImage, MediaItem } from "@/lib/media/types";

const keyOf = (images: GalleryImage[]) =>
  images.map((i) => [i.versionId, i.role, i.alt, i.caption].join("\u0001")).join("\u0002");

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
 * Local draft of the images of a product. Nothing is persisted here: the product form sends
 * `payload` on save, and `dirty` tells whether there is anything to send.
 */
export function useProductGallery(initial: GalleryImage[]) {
  const [images, setImages] = useState(initial);

  const signature = keyOf(initial);
  useEffect(() => {
    setImages(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return {
    images,
    dirty: keyOf(images) !== signature,
    payload: images.map((image) => ({
      versionId: image.versionId,
      role: image.role,
      alt: image.alt,
      caption: image.caption,
    })),
    edit: (index: number, change: Partial<GalleryImage>) =>
      setImages((current) =>
        current.map((image, position) => (position === index ? { ...image, ...change } : image)),
      ),
    move: (index: number, direction: -1 | 1) =>
      setImages((current) => {
        const target = index + direction;
        if (target < 0 || target >= current.length) return current;
        const next = [...current];
        [next[index], next[target]] = [next[target] as GalleryImage, next[index] as GalleryImage];
        return next;
      }),
    setPrimary: (index: number) =>
      setImages((current) =>
        current.map((item, position) => ({
          ...item,
          role: position === index ? "primary" : "gallery",
        })),
      ),
    remove: (index: number) =>
      setImages((current) => withPrimary(current.filter((_, position) => position !== index))),
    add: (items: MediaItem[]) =>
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
      ),
  };
}

export type ProductGalleryDraft = ReturnType<typeof useProductGallery>;
