import { ProductPlaceholder } from "@/components/site/shop/product-placeholder";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";

export function ProductGallery() {
  const texts = useShopTexts();
  return (
    <div role="group" aria-label={texts.pdp.galleryLabel} className="flex flex-col gap-3">
      <ProductPlaceholder />
    </div>
  );
}
