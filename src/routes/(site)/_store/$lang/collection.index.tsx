import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  CLOSED_COUNTRY_OPTION,
  MarketSelector,
  type MarketSelection,
} from "@/components/site/shop/market-selector";
import { ProductCard } from "@/components/site/shop/product-card";
import { ShopEmpty, ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { shopControlClass, shopLinkClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import type { Language } from "@/lib/shared/content/types";
import { isSupportedLanguage } from "@/lib/shared/language";
import { logError } from "@/lib/shared/logger";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { prefetchCatalog, shopCatalogQuery } from "@/lib/site/shop/catalog-queries";
import {
  CATALOG_DEFAULT_LIMIT,
  CatalogStatus,
  type CatalogItem,
} from "@/lib/site/shop/catalog-types";
import { buildShopHead } from "@/lib/site/shop/seo";
import { getShopSeo } from "@/lib/site/shop/seo.functions";
import { joinWaitlist } from "@/lib/site/shop/waitlist.functions";

const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const MAX_PAGE = 500;
const LOCALE_BY_LANGUAGE: Record<Language, string> = { pt: "pt-PT", en: "en", es: "es" };

const SortKey = { Relevance: "relevance", PriceAsc: "price_asc", PriceDesc: "price_desc" } as const;
type SortKey = (typeof SortKey)[keyof typeof SortKey];
type UrlSort = Exclude<SortKey, typeof SortKey.Relevance>;

const isUrlSort = (value: unknown): value is UrlSort =>
  value === SortKey.PriceAsc || value === SortKey.PriceDesc;

type ShopSearch = { country?: string; page?: number; sort?: UrlSort };

const searchOf = (country: string | undefined, page: number, sort: SortKey): ShopSearch => ({
  ...(country ? { country } : {}),
  ...(page > 1 ? { page } : {}),
  ...(isUrlSort(sort) ? { sort } : {}),
});

const sortItems = (items: CatalogItem[], sort: SortKey): CatalogItem[] => {
  if (sort === SortKey.PriceAsc)
    return [...items].sort((a, b) => a.fromPriceCents - b.fromPriceCents);
  if (sort === SortKey.PriceDesc)
    return [...items].sort((a, b) => b.fromPriceCents - a.fromPriceCents);
  return items;
};

export const Route = createFileRoute("/(site)/_store/$lang/collection/")({
  beforeLoad: ({ params }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
  },
  validateSearch: ({ country, page, sort }: Record<string, unknown>): ShopSearch => ({
    ...(typeof country === "string" && COUNTRY_PATTERN.test(country) ? { country } : {}),
    ...(typeof page === "number" && Number.isInteger(page) && page > 1 && page <= MAX_PAGE
      ? { page }
      : {}),
    ...(isUrlSort(sort) ? { sort } : {}),
  }),
  loaderDeps: ({ search }) => ({ country: search.country, page: search.page ?? 1 }),
  loader: async ({ deps, context }) => {
    const [seo] = await Promise.all([
      getShopSeo({ data: { country: deps.country, page: deps.page } }).catch((error: unknown) => {
        logError("shop index seo failed", error);
        return undefined;
      }),
      prefetchCatalog(context.queryClient, deps.country, deps.page),
    ]);
    return seo;
  },
  head: ({ loaderData, matches }) => {
    const texts = shopTextsOf(matches).index;
    return buildShopHead(loaderData && { ...loaderData, title: null }, {
      title: texts.title,
      description: texts.description,
    });
  },
  component: ShopIndex,
});

function Catalog({
  marketId,
  currency,
  country,
  page,
  sort,
  onSortChange,
}: {
  marketId: string;
  currency: string;
  country: string;
  page: number;
  sort: SortKey;
  onSortChange: (sort: SortKey) => void;
}) {
  const texts = useShopTexts();
  const lang = useShopLanguage();
  const query = useQuery(shopCatalogQuery(marketId, page));

  if (query.isPending) return <ShopLoading />;
  if (query.isError)
    return <ShopError message={texts.errors.catalog} onRetry={() => query.refetch()} />;
  const catalog = query.data;
  if (catalog.status !== CatalogStatus.Ok) {
    return <ShopError message={texts.status[catalog.status]} />;
  }
  if (catalog.items.length === 0) return <ShopEmpty />;
  const hasNext = page * CATALOG_DEFAULT_LIMIT < catalog.total;
  const items = sortItems(catalog.items, sort);
  const sortLabels: Record<SortKey, string> = {
    [SortKey.Relevance]: texts.card.sortRelevance,
    [SortKey.PriceAsc]: texts.card.sortPriceAsc,
    [SortKey.PriceDesc]: texts.card.sortPriceDesc,
  };
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p role="status" className="text-sm text-tinta-suave">
          {texts.card.results(catalog.total)}
          {catalog.total > CATALOG_DEFAULT_LIMIT ? ` · ${texts.card.sortedOnPage}` : null}
        </p>
        <label className="flex flex-col gap-1 text-sm text-tinta sm:w-72">
          {texts.card.sortLabel}
          <select
            value={sort}
            onChange={(event) => onSortChange(event.target.value as SortKey)}
            className={shopControlClass}
          >
            {Object.values(SortKey).map((key) => (
              <option key={key} value={key}>
                {sortLabels[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.id}>
            <ProductCard
              item={item}
              currency={catalog.currency ?? currency}
              country={country}
              marketId={marketId}
            />
          </li>
        ))}
      </ul>
      <nav className="flex justify-between">
        {page > 1 ? (
          <Link
            to="/$lang/collection"
            params={{ lang }}
            search={searchOf(country, page - 1, sort)}
            className={shopLinkClass}
          >
            {texts.index.previous}
          </Link>
        ) : (
          <span />
        )}
        {hasNext ? (
          <Link
            to="/$lang/collection"
            params={{ lang }}
            search={searchOf(country, page + 1, sort)}
            className={shopLinkClass}
          >
            {texts.index.next}
          </Link>
        ) : null}
      </nav>
    </div>
  );
}

function ShopIndex() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const markets = useShopMarkets();
  const texts = useShopTexts();
  const language = useShopLanguage();
  const [extra, setExtra] = useState({
    locale: LOCALE_BY_LANGUAGE[language],
    closedCountry: null as string | null,
    other: false,
  });
  const selection: MarketSelection = {
    country: extra.other ? CLOSED_COUNTRY_OPTION : (search.country ?? null),
    locale: extra.locale,
    closedCountry: extra.closedCountry,
  };
  const market = markets.data?.find((item) => item.countryCode === search.country) ?? null;
  const notEnabled = Boolean(markets.data && search.country && !market && !extra.other);

  const change = (next: MarketSelection) => {
    const other = next.country === CLOSED_COUNTRY_OPTION;
    setExtra({ locale: next.locale, closedCountry: next.closedCountry, other });
    navigate({
      search: !other && next.country ? { country: next.country } : {},
      replace: true,
    });
  };

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-tinta">{texts.index.heading}</h1>
        <p className="text-tinta-suave">{texts.index.lead}</p>
      </header>
      {markets.isPending ? <ShopLoading /> : null}
      {markets.isError ? (
        <ShopError message={texts.errors.catalog} onRetry={() => markets.refetch()} />
      ) : null}
      {markets.data ? (
        <MarketSelector
          markets={markets.data}
          value={selection}
          onChange={change}
          onJoin={(input) => joinWaitlist({ data: input })}
        />
      ) : null}
      {notEnabled ? <ShopError message={texts.index.notEnabled} /> : null}
      {market && !extra.other ? (
        <Catalog
          marketId={market.id}
          currency={market.currency}
          country={market.countryCode}
          page={search.page ?? 1}
          sort={search.sort ?? SortKey.Relevance}
          onSortChange={(next) =>
            navigate({ search: searchOf(search.country, 1, next), replace: true })
          }
        />
      ) : null}
    </div>
  );
}
