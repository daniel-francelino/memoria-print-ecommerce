import { PackageX, ShoppingBag } from "lucide-react";
import { useId } from "react";
import { ProductImage } from "@/components/site/shop/product-image";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { ShopImage } from "@/lib/site/shop/catalog-types";

const disabledActionClass =
  "absolute bottom-3 right-3 inline-flex min-h-11 min-w-11 cursor-not-allowed items-center justify-center rounded-full bg-terracota-escura px-3 text-areia-clara opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function UnavailableCard({ name, image }: { name: string; image: ShopImage | null }) {
  const texts = useShopTexts();
  const reasonId = useId();
  return (
    <article className="flex h-full flex-col gap-3">
      <div className="relative">
        <ProductImage image={image} name={name} className="opacity-60" />
        <button
          type="button"
          aria-disabled="true"
          aria-label={texts.catalog.unavailableAction(name)}
          aria-describedby={reasonId}
          className={disabledActionClass}
        >
          <ShoppingBag className="size-5" aria-hidden />
        </button>
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg leading-snug text-tinta">{name}</h2>
        <p className="flex items-center gap-2 font-semibold text-tinta">
          <PackageX className="size-5 shrink-0" aria-hidden />
          {texts.catalog.unavailable}
        </p>
        <p id={reasonId} className="text-sm text-tinta-suave">
          {texts.catalog.unavailableReason}
        </p>
      </div>
    </article>
  );
}
