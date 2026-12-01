import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { catalogItemOf } from "@/components/site/shop/listing-card";
import { ProductCard } from "@/components/site/shop/product-card";
import { ShopEmpty, ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { shopControlClass, shopLinkClass } from "@/components/site/shop/shop-styles";
import { useOpenListing } from "@/components/site/shop/use-open-listing";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { isSupportedLanguage } from "@/lib/shared/language";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import type { CatalogItem } from "@/lib/site/shop/catalog-types";

const SortKey = { Relevance: "relevance", PriceAsc: "price_asc", PriceDesc: "price_desc" } as const;
type SortKey = (typeof SortKey)[keyof typeof SortKey];

const isSortKey = (value: string): value is SortKey =>
  Object.values<string>(SortKey).includes(value);

const sortItems = (items: CatalogItem[], sort: SortKey): CatalogItem[] => {
  if (sort === SortKey.PriceAsc)
    return [...items].sort((a, b) => a.fromPriceCents - b.fromPriceCents);
  if (sort === SortKey.PriceDesc)
    return [...items].sort((a, b) => b.fromPriceCents - a.fromPriceCents);
  return items;
};

export const Route = createFileRoute("/(site)/_store/$lang/collection/$slug")({
  beforeLoad: ({ params }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
  },
  head: ({ matches }) => ({ meta: [{ title: shopTextsOf(matches).index.title }] }),
  component: CollectionPage,
});

function CollectionItems({ slug }: { slug: string }) {
  const texts = useShopTexts();
  const language = useShopLanguage();
  const [sort, setSort] = useState<SortKey>(SortKey.Relevance);
  const open = useOpenListing({});
  if (!open) return <ShopLoading />;
  const collection = open.listing.collections.find((item) => item.slug === slug);
  if (!collection) return <ShopError message={texts.errors.catalog} />;
  const cards = open.listing.items
    .filter((item) => item.collectionId === collection.id)
    .flatMap((item) => {
      const card = catalogItemOf(item, language);
      return card ? [card] : [];
    });
  if (cards.length === 0) return <ShopEmpty />;
  const labels: Record<SortKey, string> = {
    [SortKey.Relevance]: texts.card.sortRelevance,
    [SortKey.PriceAsc]: texts.card.sortPriceAsc,
    [SortKey.PriceDesc]: texts.card.sortPriceDesc,
  };
  const description = collection.description[language].trim() || collection.description.pt;
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-tinta">{collection.name}</h1>
        {description ? <p className="max-w-2xl text-tinta-suave">{description}</p> : null}
      </header>
      <label className="flex flex-col gap-1 text-sm text-tinta sm:w-72">
        {texts.card.sortLabel}
        <select
          value={sort}
          onChange={(event) => {
            if (isSortKey(event.target.value)) setSort(event.target.value);
          }}
          className={shopControlClass}
        >
          {Object.values(SortKey).map((key) => (
            <option key={key} value={key}>
              {labels[key]}
            </option>
          ))}
        </select>
      </label>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
        {sortItems(cards, sort).map((item) => (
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
    </div>
  );
}

function CollectionPage() {
  const { slug, lang } = Route.useParams();
  const texts = useShopTexts();
  const markets = useShopMarkets();
  return (
    <div className="flex flex-col gap-8">
      <Link to="/$lang/collection" params={{ lang }} className={shopLinkClass}>
        {texts.product.back}
      </Link>
      {markets.isPending ? <ShopLoading /> : null}
      {markets.data && markets.data.length === 0 ? (
        <ShopError message={texts.status.market_not_open} />
      ) : null}
      {markets.data && markets.data.length > 0 ? <CollectionItems slug={slug} /> : null}
    </div>
  );
}
