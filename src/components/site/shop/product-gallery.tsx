import { ProductImage } from "@/components/site/shop/product-image";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ZoomableImage } from "@/components/site/shop/zoomable-image";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

export function ProductGallery({ images, name }: { images: ShopImage[]; name: string }) {
  const texts = useShopTexts();
  const main = images[0] ?? null;
  return (
    <div role="group" aria-label={texts.pdp.galleryLabel} className="flex flex-col gap-3">
      {main ? (
        <ZoomableImage image={main} name={name}>
          <ProductImage image={main} name={name} eager />
        </ZoomableImage>
      ) : (
        <ProductImage image={null} name={name} eager />
      )}
    </div>
  );
}
