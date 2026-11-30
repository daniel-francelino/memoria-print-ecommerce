import { Link } from "@tanstack/react-router";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { ProductPlaceholder } from "@/components/site/shop/product-placeholder";
import type { CatalogItem } from "@/lib/site/shop/catalog-types";

const variantsLabel = (count: number) => (count === 1 ? "1 formato" : `${count} formatos`);

export function ProductCard({
  item,
  currency,
  country,
}: {
  item: CatalogItem;
  currency: string;
  country: string;
}) {
  return (
    <Link
      to="/shop/$productId"
      params={{ productId: item.id }}
      search={{ country }}
      className="flex flex-col gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ProductPlaceholder />
      <h2 className="font-display text-lg text-tinta">{item.name}</h2>
      <PriceDisplay cents={item.fromPriceCents} currency={currency} from />
      <p className="text-sm text-tinta-suave">{variantsLabel(item.variantCount)}</p>
    </Link>
  );
}
