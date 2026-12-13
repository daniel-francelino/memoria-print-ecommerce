import { ProductCard } from "@/components/site/shop/product-card";
import { catalogItemOf } from "@/components/site/shop/listing-card";
import { StorefrontSkeleton } from "@/components/site/shop/storefront-skeleton";
import { useOpenListingState } from "@/components/site/shop/use-open-listing";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { useRender } from "@/hooks/site/render/use-render";

const FALLBACK_COUNT = 8;

type RowTexts = { eyebrow: string; heading: string; viewAll: string; text?: string };

export function ProductRowBlock({
  texts,
  productIds,
  viewAllHref,
  anchorId,
  fallbackToAll = false,
}: {
  texts: RowTexts;
  productIds: string[];
  viewAllHref: string | null;
  anchorId?: string;
  fallbackToAll?: boolean;
}) {
  const language = useShopLanguage();
  const { site } = useRender();
  const { open, pending } = useOpenListingState(
    productIds.length > 0 ? { productIds } : fallbackToAll ? {} : { featuredOnly: true },
  );
  if (pending) return <StorefrontSkeleton />;
  if (!open) return null;
  const cards = open.listing.items.flatMap((item) => {
    const card = catalogItemOf(item, language, site.links.productSlugs);
    return card ? [card] : [];
  });
  const items = productIds.length === 0 && fallbackToAll ? cards.slice(0, FALLBACK_COUNT) : cards;
  if (items.length === 0) return null;
  return (
    <section id={anchorId} className="mx-auto w-full max-w-6xl scroll-mt-24 px-6 py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-2xl flex-col gap-1">
          {texts.eyebrow ? <p className="font-hand text-xl text-azul">{texts.eyebrow}</p> : null}
          <h2 className="font-display text-3xl text-tinta">{texts.heading}</h2>
          {texts.text ? (
            <p className="mt-2 leading-relaxed text-tinta-suave">{texts.text}</p>
          ) : null}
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
