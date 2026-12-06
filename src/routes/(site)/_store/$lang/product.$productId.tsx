import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import type { AddOutcome } from "@/components/site/shop/add-to-cart-button";
import { ProductDetail } from "@/components/site/shop/product-detail";
import {
  ShopEmpty,
  ShopError,
  ShopLoading,
  ShopLoadingVariant,
} from "@/components/site/shop/shop-states";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { UnavailableProduct } from "@/components/site/shop/unavailable-product";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { logError } from "@/lib/shared/logger";
import { isSupportedLanguage } from "@/lib/shared/language";
import { QueryKey } from "@/lib/shared/query-keys";
import { addToCart } from "@/lib/site/shop/cart.functions";
import { CatalogStatus } from "@/lib/site/shop/catalog-types";
import { prefetchProduct, shopProductQuery } from "@/lib/site/shop/catalog-queries";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { buildShopHead } from "@/lib/site/shop/seo";
import { getShopSeo } from "@/lib/site/shop/seo.functions";

const COUNTRY_PATTERN = /^[A-Z]{2}$/;

export const Route = createFileRoute("/(site)/_store/$lang/product/$productId")({
  beforeLoad: ({ params }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
  },
  validateSearch: ({ country }: Record<string, unknown>): { country?: string } =>
    typeof country === "string" && COUNTRY_PATTERN.test(country) ? { country } : {},
  loaderDeps: ({ search }) => ({ country: search.country }),
  loader: async ({ params, deps, context }) => {
    const [seo] = await Promise.all([
      getShopSeo({ data: { country: deps.country, productId: params.productId } }).catch(
        (error: unknown) => {
          logError("shop product seo failed", error);
          return undefined;
        },
      ),
      prefetchProduct(context.queryClient, deps.country, params.productId),
    ]);
    return seo;
  },
  head: ({ loaderData, matches }) => {
    const texts = shopTextsOf(matches).product;
    return buildShopHead(loaderData, { title: texts.title, description: texts.description });
  },
  component: ShopProductPage,
});

function ProductBody({ marketId, productId }: { marketId: string; productId: string }) {
  const texts = useShopTexts();
  const queryClient = useQueryClient();
  const { requestCurrency } = useSelectedCurrency();
  const query = useQuery(shopProductQuery(marketId, productId, requestCurrency));

  const add = async (variantId: string, quantity: number): Promise<AddOutcome> => {
    try {
      const result = await addToCart({
        data: { marketId, variantId, quantity, currency: requestCurrency },
      });
      if (!result.ok) return { ok: false, message: result.message };
      await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
      return { ok: true };
    } catch {
      return { ok: false, message: texts.product.addFailed };
    }
  };

  if (query.isPending) return <ShopLoading variant={ShopLoadingVariant.Product} />;
  if (query.isError)
    return <ShopError message={texts.errors.product} onRetry={() => query.refetch()} />;
  const { status, product, currency } = query.data;
  if (status === CatalogStatus.ItemUnavailable) return <UnavailableProduct productId={productId} />;
  if (status !== CatalogStatus.Ok) return <ShopError message={texts.status[status]} />;
  if (!product || !currency) return <ShopError message={texts.errors.product} />;
  if (product.variants.length === 0) return <ShopEmpty />;
  return (
    <ProductDetail
      key={product.id}
      productId={product.id}
      name={product.name}
      description={product.description}
      images={product.images}
      variants={product.variants}
      currency={currency}
      onAdd={add}
    />
  );
}

function ShopProductPage() {
  const { productId, lang } = Route.useParams();
  const { country } = Route.useSearch();
  const texts = useShopTexts();
  const { markets, market: selected } = useSelectedMarket();
  const market = markets.data
    ? country
      ? (markets.data.find((item) => item.countryCode === country) ?? null)
      : selected
    : null;

  return (
    <div className="flex flex-col gap-8">
      <Link to="/$lang/collection" params={{ lang }} className={shopLinkClass}>
        {texts.product.back}
      </Link>
      {markets.isPending ? <ShopLoading variant={ShopLoadingVariant.Product} /> : null}
      {markets.isError ? (
        <ShopError message={texts.errors.product} onRetry={() => markets.refetch()} />
      ) : null}
      {markets.data && !market ? <ShopError message={texts.errors.product} /> : null}
      {market ? <ProductBody marketId={market.id} productId={productId} /> : null}
    </div>
  );
}
