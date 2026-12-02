import { Link } from "@tanstack/react-router";
import { PackageX } from "lucide-react";
import { ProductImage } from "@/components/site/shop/product-image";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

export function UnavailableCard({
  id,
  name,
  image,
  country,
}: {
  id: string;
  name: string;
  image: ShopImage | null;
  country: string;
}) {
  const texts = useShopTexts();
  const lang = useShopLanguage();
  return (
    <article className="flex h-full flex-col gap-3">
      <Link
        to="/$lang/product/$productId"
        params={{ lang, productId: id }}
        search={{ country }}
        aria-label={texts.catalog.unavailableAction(name)}
        className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ProductImage image={image} name={name} className="opacity-60" />
      </Link>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg leading-snug text-tinta">
          <Link
            to="/$lang/product/$productId"
            params={{ lang, productId: id }}
            search={{ country }}
            className="rounded-sm hover:text-terracota-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {name}
          </Link>
        </h2>
        <p className="flex items-center gap-1.5 font-semibold text-tinta-suave">
          <PackageX className="size-4 shrink-0" aria-hidden />
          {texts.catalog.unavailable}
        </p>
      </div>
    </article>
  );
}
