import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import type { AddOutcome } from "@/components/site/shop/add-to-cart-button";
import { ProductDetail } from "@/components/site/shop/product-detail";
import {
  ShopEmpty,
  ShopError,
  ShopLoading,
  ShopLoadingVariant,
} from "@/components/site/shop/shop-states";
import { UnavailableProduct } from "@/components/site/shop/unavailable-product";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { productPath } from "@/lib/shared/content/store-paths";
import { isSupportedLanguage, type Language } from "@/lib/shared/language";
import { logError } from "@/lib/shared/logger";
import { QueryKey } from "@/lib/shared/query-keys";
import { addToCart } from "@/lib/site/shop/cart.functions";
import { CatalogStatus } from "@/lib/site/shop/catalog-types";
import { prefetchProduct, shopProductQuery } from "@/lib/site/shop/catalog-queries";
import { SITE_URL } from "@/lib/shared/contact";
import { decideProductRef, isProductRefShape, ProductRefKind } from "@/lib/site/shop/product-ref";
import { resolveProductRef } from "@/lib/site/shop/product-ref.functions";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { buildShopHead, minimalProductSeo } from "@/lib/site/shop/seo";
import { getShopSeo } from "@/lib/site/shop/seo.functions";

const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const REDIRECT_PERMANENT = 301;
const RESOLVE_FAILED = "product ref unavailable";

export const Route = createFileRoute("/(site)/_store/$lang/product/$productId")({
  beforeLoad: ({ params }) => {
    if (!isSupportedLanguage(params.lang)) throw notFound();
  },
  validateSearch: ({ country }: Record<string, unknown>): { country?: string } =>
    typeof country === "string" && COUNTRY_PATTERN.test(country) ? { country } : {},
  loaderDeps: ({ search }) => ({ country: search.country }),
  loader: async ({ params, deps, context, location }) => {
    const language = params.lang as Language;
    if (!isProductRefShape(params.productId)) throw notFound();
    const resolved = await resolveProductRef({
      data: { locale: language, ref: params.productId },
    });
    if (!resolved.ok) throw new Error(RESOLVE_FAILED);
    const decision = decideProductRef(params.productId, resolved.resolved);
    if (decision.kind === ProductRefKind.NotFound) throw notFound();
    if (decision.kind === ProductRefKind.Redirect) {
      throw redirect({
        href: `${productPath(language, encodeURIComponent(decision.slug))}${location.searchStr}`,
        statusCode: REDIRECT_PERMANENT,
      });
    }
    const [seo] = await Promise.all([
      getShopSeo({
        data: {
          country: deps.country,
          language,
          product: { id: decision.id, slug: decision.slug },
        },
      }).catch((error: unknown) => {
        logError("shop product seo failed", error);
        return minimalProductSeo(SITE_URL, language, decision.slug);
      }),
      prefetchProduct(context.queryClient, deps.country, decision.id, language),
    ]);
    return { seo, productId: decision.id };
  },
  head: ({ loaderData, matches }) => {
    const texts = shopTextsOf(matches).product;
    return buildShopHead(loaderData?.seo, { title: texts.title, description: texts.description });
  },
  component: ShopProductPage,
});

function ProductBody({
  marketId,
  productId,
  language,
}: {
  marketId: string;
  productId: string;
  language: Language;
}) {
  const texts = useShopTexts();
  const queryClient = useQueryClient();
  const { requestCurrency } = useSelectedCurrency();
  const query = useQuery(shopProductQuery(marketId, productId, requestCurrency, language));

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
  const { status, product, currency, showcase } = query.data;
  if (status === CatalogStatus.ItemUnavailable && showcase) {
    return <UnavailableProduct showcase={showcase} />;
  }
  if (status !== CatalogStatus.Ok) return <ShopError message={texts.status[status]} />;
  if (!product || !currency) return <ShopError message={texts.errors.product} />;
  if (product.variants.length === 0) return <ShopEmpty />;
  return (
    <ProductDetail
      key={product.id}
      productId={product.id}
      name={product.name}
      description={product.richDescription}
      images={product.images}
      variants={product.variants}
      currency={currency}
      contentBlocks={product.contentBlocks}
      sizeGuide={product.contentBlocks?.sizeGuide ?? null}
      onAdd={add}
    />
  );
}

function ShopProductPage() {
  const { lang } = Route.useParams();
  const { productId } = Route.useLoaderData();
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
      {markets.isPending ? <ShopLoading variant={ShopLoadingVariant.Product} /> : null}
      {markets.isError ? (
        <ShopError message={texts.errors.product} onRetry={() => markets.refetch()} />
      ) : null}
      {markets.data && !market ? <ShopError message={texts.errors.product} /> : null}
      {market ? (
        <ProductBody marketId={market.id} productId={productId} language={lang as Language} />
      ) : null}
    </div>
  );
}
