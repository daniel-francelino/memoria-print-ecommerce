import { useEffect, useRef, useState } from "react";
import type { PickedImage } from "@/components/site/shop/support/support-image-picker";
import { pickSupportImages } from "@/lib/site/shop/support/support-client";
import type { SupportFailure } from "@/lib/site/shop/support/support-outcome";

export function useSupportImages(messageOf: (reason: SupportFailure) => string) {
  const [images, setImages] = useState<PickedImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const imagesRef = useRef<PickedImage[]>([]);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(
    () => () => {
      for (const image of imagesRef.current) URL.revokeObjectURL(image.url);
    },
    [],
  );

  const pick = (files: File[]) => {
    const { accepted, rejection } = pickSupportImages(images.length, files);
    setError(rejection ? messageOf(rejection) : null);
    if (accepted.length === 0) return;
    setImages((current) => [
      ...current,
      ...accepted.map((file) => ({
        id: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
      })),
    ]);
  };

  const remove = (id: string) => {
    const target = images.find((image) => image.id === id);
    if (target) URL.revokeObjectURL(target.url);
    setImages((current) => current.filter((image) => image.id !== id));
    setError(null);
  };

  const reset = () => {
    for (const image of imagesRef.current) URL.revokeObjectURL(image.url);
    setImages([]);
    setError(null);
  };

  return { images, error, pick, remove, reset };
}
