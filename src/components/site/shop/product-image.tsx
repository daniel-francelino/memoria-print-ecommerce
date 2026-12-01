import { ImageSource, altOf } from "@/components/site/shop/image-source";
import { ProductPlaceholder } from "@/components/site/shop/product-placeholder";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

export function ProductImage({
  image,
  name,
  source = ImageSource.Full,
  eager = false,
  className,
}: {
  image: ShopImage | null;
  name: string;
  source?: ImageSource;
  eager?: boolean;
  className?: string;
}) {
  const language = useShopLanguage();
  if (!image) return <ProductPlaceholder />;
  return (
    <img
      src={source === ImageSource.Thumb ? image.thumbUrl : image.url}
      alt={altOf(image, language, name)}
      width={image.width}
      height={image.height}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={cn(
        "aspect-[4/5] w-full rounded-md border border-borda bg-areia-clara object-cover",
        className,
      )}
    />
  );
}
