import { ProductImage } from "@/components/site/shop/product-image";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

export function ProductGallery({ images, name }: { images: ShopImage[]; name: string }) {
  const texts = useShopTexts();
  return (
    <div role="group" aria-label={texts.pdp.galleryLabel} className="flex flex-col gap-3">
      <ProductImage image={images[0] ?? null} name={name} eager />
    </div>
  );
}
