import { ImagePlus, X } from "lucide-react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { useId, useRef } from "react";
import { cn } from "@/lib/shared/utils";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import {
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_ATTACHMENT_MIMES,
} from "@/lib/site/support/support-types";

export type PickedImage = { id: string; file: File; url: string };

export function SupportImagePicker({
  images,
  disabled,
  error,
  onPick,
  onRemove,
}: {
  images: readonly PickedImage[];
  disabled: boolean;
  error: string | null;
  onPick: (files: File[]) => void;
  onRemove: (id: string) => void;
}) {
  const texts = useShopTexts().support;
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const errorId = useId();
  const full = images.length >= SUPPORT_ATTACHMENT_MAX_COUNT;

  return (
    <FieldGroup legend={texts.attachmentsLabel} gap="sm">
      <p id={hintId} className="text-sm text-tinta-suave">
        {texts.attachmentsHint}
      </p>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={SUPPORT_ATTACHMENT_MIMES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          onPick(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={disabled || full}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          onClick={() => inputRef.current?.click()}
          className={cn(shopSecondaryButtonClass, shopButtonContentClass)}
        >
          <ImagePlus className={shopButtonIconClass} aria-hidden />
          {texts.addImages}
        </button>
        <span className="text-sm text-tinta-suave" aria-live="polite">
          {texts.imageCount(images.length, SUPPORT_ATTACHMENT_MAX_COUNT)}
        </span>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-terracota-escura">
          {error}
        </p>
      ) : null}
      {images.length > 0 ? (
        <ul className="grid grid-cols-3 gap-3">
          {images.map((image) => (
            <li key={image.id} className="relative">
              <img
                src={image.url}
                alt={texts.previewAlt(image.file.name)}
                className="aspect-square w-full rounded-md border border-borda object-cover"
              />
              <button
                type="button"
                disabled={disabled}
                aria-label={texts.removeImage(image.file.name)}
                onClick={() => onRemove(image.id)}
                className="absolute right-1 top-1 inline-flex size-11 items-center justify-center rounded-full bg-areia-clara/90 text-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </FieldGroup>
  );
}
