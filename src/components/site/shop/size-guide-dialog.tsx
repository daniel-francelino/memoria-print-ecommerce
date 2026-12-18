import { useMemo } from "react";
import { RichTextView } from "@/components/site/render/rich-text";
import { altOf } from "@/components/site/shop/image-source";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/shared/ui/dialog";
import type { ShopRichBlock } from "@/lib/site/shop/catalog-types";
import { blockDoc, pictureLookup } from "@/lib/site/shop/block-view";
import { descriptionLinkResolver } from "@/lib/site/shop/product-description";

const triggerClass =
  "inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-md border border-borda bg-areia-clara px-4 text-sm font-semibold text-tinta transition-colors hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function SizeGuideDialog({ guide }: { guide: ShopRichBlock }) {
  const texts = useShopTexts();
  const language = useShopLanguage();
  const doc = useMemo(() => blockDoc(guide.body, language), [guide.body, language]);
  const ctx = useMemo(
    () => ({ resolve: descriptionLinkResolver(language), pictureOf: pictureLookup(doc) }),
    [doc, language],
  );
  const image = guide.image;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={triggerClass}>
          {texts.sizeGuide.button}
        </button>
      </DialogTrigger>
      <DialogContent
        closeLabel={texts.sizeGuide.close}
        className="max-w-2xl"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="pr-10 text-center leading-snug text-tinta sm:text-left">
            {texts.sizeGuide.title}
          </DialogTitle>
        </DialogHeader>
        {image ? (
          <img
            src={image.url}
            alt={altOf(image, language, texts.sizeGuide.title)}
            width={image.width}
            height={image.height}
            className="h-auto w-full max-w-full rounded-md"
          />
        ) : null}
        {doc ? <RichTextView doc={doc} ctx={ctx} className="[&>*:first-child]:mt-0" /> : null}
      </DialogContent>
    </Dialog>
  );
}
