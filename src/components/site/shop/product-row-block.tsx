import { ProductCard } from "@/components/site/shop/product-card";
import { catalogItemOf } from "@/components/site/shop/listing-card";
import { useOpenListing } from "@/components/site/shop/use-open-listing";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";

type RowTexts = { eyebrow: string; heading: string; viewAll: string };

export function ProductRowBlock({
  texts,
  productIds,
  viewAllHref,
}: {
  texts: RowTexts;
  productIds: string[];
  viewAllHref: string | null;
}) {
  const language = useShopLanguage();
  const open = useOpenListing(productIds.length > 0 ? { productIds } : { featuredOnly: true });
  if (!open) return null;
  const items = open.listing.items.flatMap((item) => {
    const card = catalogItemOf(item, language);
    return card ? [card] : [];
  });
  if (items.length === 0) return null;
  return (
    <section className="mx-auto w-full max-w-6xl px-6 py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          {texts.eyebrow ? <p className="font-hand text-xl text-azul">{texts.eyebrow}</p> : null}
          <h2 className="font-display text-3xl text-tinta">{texts.heading}</h2>
        </div>
        {viewAllHref && texts.viewAll ? (
          <a
            href={viewAllHref}
            className="min-h-11 py-2 font-semibold text-terracota-escura underline"
          >
            {texts.viewAll}
          </a>
        ) : null}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.id}>
            <ProductCard
              item={item}
              currency={open.currency}
              country={open.country}
              marketId={open.marketId}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
