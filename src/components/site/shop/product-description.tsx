import { useMemo } from "react";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { RichTextView } from "@/components/site/render/rich-text";
import { readDescription } from "@/lib/shared/content/product-description";
import type { JsonValue } from "@/lib/shared/content/types";
import { descriptionDoc, descriptionLinkResolver } from "@/lib/site/shop/product-description";

const NO_PICTURE = () => null;

export function ProductDescription({ description }: { description: JsonValue | null | undefined }) {
  const language = useShopLanguage();
  const doc = useMemo(
    () => descriptionDoc(readDescription(description), language),
    [description, language],
  );
  const ctx = useMemo(
    () => ({ resolve: descriptionLinkResolver(language), pictureOf: NO_PICTURE }),
    [language],
  );
  if (!doc) return null;
  return <RichTextView doc={doc} ctx={ctx} className="[&>*:first-child]:mt-0" />;
}
