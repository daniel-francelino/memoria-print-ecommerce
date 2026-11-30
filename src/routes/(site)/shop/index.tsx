import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  CLOSED_COUNTRY_OPTION,
  MarketSelector,
  type MarketSelection,
} from "@/components/site/shop/market-selector";
import { ProductCard } from "@/components/site/shop/product-card";
import { ShopEmpty, ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { logError } from "@/lib/shared/logger";
import { prefetchCatalog, shopCatalogQuery } from "@/lib/site/shop/catalog-queries";
import {
  CATALOG_DEFAULT_LIMIT,
  CatalogStatus,
  catalogStatusLabels,
} from "@/lib/site/shop/catalog-types";
import { buildShopHead } from "@/lib/site/shop/seo";
import { getShopSeo } from "@/lib/site/shop/seo.functions";
import { joinWaitlist } from "@/lib/site/shop/waitlist.functions";

const PAGE_TITLE = "Prints | Memoria Print";
const PAGE_DESCRIPTION =
  "Prints autorais para guardar o que importa. Escolha o país e veja o que chega até você.";
const HEADING = "Prints para guardar o que importa";
const LEAD = "Escolha onde você está e veja o que podemos levar até aí.";
const DEFAULT_LOCALE = "pt-BR";
const LOAD_ERROR = "Não foi possível carregar os prints agora.";
const NOT_ENABLED = "A loja ainda não envia para este país. Escolha outro na lista.";
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const MAX_PAGE = 500;
const PREVIOUS_LABEL = "Ver os anteriores";
const NEXT_LABEL = "Ver mais prints";

export const Route = createFileRoute("/(site)/shop/")({
  validateSearch: ({
    country,
    page,
  }: Record<string, unknown>): { country?: string; page?: number } => ({
    ...(typeof country === "string" && COUNTRY_PATTERN.test(country) ? { country } : {}),
    ...(typeof page === "number" && Number.isInteger(page) && page > 1 && page <= MAX_PAGE
      ? { page }
      : {}),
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
  head: ({ loaderData }) =>
    buildShopHead(loaderData, { title: PAGE_TITLE, description: PAGE_DESCRIPTION }),
  component: ShopIndex,
});

function Catalog({
  marketId,
  currency,
  country,
  page,
}: {
  marketId: string;
  currency: string;
  country: string;
  page: number;
}) {
  const query = useQuery(shopCatalogQuery(marketId, page));

  if (query.isPending) return <ShopLoading />;
  if (query.isError) return <ShopError message={LOAD_ERROR} onRetry={() => query.refetch()} />;
  const catalog = query.data;
  if (catalog.status !== CatalogStatus.Ok) {
    return <ShopError message={catalogStatusLabels[catalog.status]} />;
  }
  if (catalog.items.length === 0) return <ShopEmpty />;
  const hasNext = page * CATALOG_DEFAULT_LIMIT < catalog.total;
  return (
    <div className="flex flex-col gap-8">
      <ul className="grid grid-cols-2 gap-6 md:grid-cols-3">
        {catalog.items.map((item) => (
          <li key={item.id}>
            <ProductCard item={item} currency={catalog.currency ?? currency} country={country} />
          </li>
        ))}
      </ul>
      <nav className="flex justify-between text-sm text-tinta underline">
        {page > 1 ? (
          <Link to="/shop" search={{ country, page: page > 2 ? page - 1 : undefined }}>
            {PREVIOUS_LABEL}
          </Link>
        ) : (
          <span />
        )}
        {hasNext ? (
          <Link to="/shop" search={{ country, page: page + 1 }}>
            {NEXT_LABEL}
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
  const [extra, setExtra] = useState({
    locale: DEFAULT_LOCALE,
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
      search: { country: other ? undefined : (next.country ?? undefined) },
      replace: true,
    });
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl text-tinta">{HEADING}</h1>
        <p className="text-tinta-suave">{LEAD}</p>
      </header>
      {markets.isPending ? <ShopLoading /> : null}
      {markets.isError ? (
        <ShopError message={LOAD_ERROR} onRetry={() => markets.refetch()} />
      ) : null}
      {markets.data ? (
        <MarketSelector
          markets={markets.data}
          value={selection}
          onChange={change}
          onJoin={(input) => joinWaitlist({ data: input })}
        />
      ) : null}
      {notEnabled ? <ShopError message={NOT_ENABLED} /> : null}
      {market && !extra.other ? (
        <Catalog
          marketId={market.id}
          currency={market.currency}
          country={market.countryCode}
          page={search.page ?? 1}
        />
      ) : null}
    </main>
  );
}
