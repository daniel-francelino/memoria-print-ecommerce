import { X } from "lucide-react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { PickedImage } from "@/components/site/shop/support/support-image-picker";
import { SUPPORT_ATTACHMENT_MAX_COUNT } from "@/lib/site/support/support-types";

export function SupportComposerStrip({
  images,
  disabled,
  onRemove,
}: {
  images: readonly PickedImage[];
  disabled: boolean;
  onRemove: (id: string) => void;
}) {
  const texts = useShopTexts().support;
  if (images.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-wrap gap-2">
        {images.map((image) => (
          <li key={image.id} className="relative">
            <img
              src={image.url}
              alt={texts.previewAlt(image.file.name)}
              className="size-14 rounded-lg border border-borda object-cover"
            />
            <button
              type="button"
              disabled={disabled}
              aria-label={texts.removeImage(image.file.name)}
              onClick={() => onRemove(image.id)}
              className="absolute -right-2 -top-2 inline-flex size-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <span className="inline-flex size-6 items-center justify-center rounded-full border border-borda bg-areia-clara text-tinta">
                <X aria-hidden="true" className="size-3.5" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <span className="text-xs text-tinta-suave" aria-live="polite">
        {texts.imageCount(images.length, SUPPORT_ATTACHMENT_MAX_COUNT)}
      </span>
    </div>
  );
}
