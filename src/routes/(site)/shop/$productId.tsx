import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import type { AddOutcome } from "@/components/site/shop/add-to-cart-button";
import { ProductDetail } from "@/components/site/shop/product-detail";
import { ShopEmpty, ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { logError } from "@/lib/shared/logger";
import { QueryKey } from "@/lib/shared/query-keys";
import { addToCart } from "@/lib/site/shop/cart.functions";
import { CatalogStatus, catalogStatusLabels } from "@/lib/site/shop/catalog-types";
import { prefetchProduct, shopProductQuery } from "@/lib/site/shop/catalog-queries";
import { buildShopHead } from "@/lib/site/shop/seo";
import { getShopSeo } from "@/lib/site/shop/seo.functions";

const PAGE_TITLE = "Print | Memoria Print";
const PAGE_DESCRIPTION = "Escolha o formato e leve este print para a sua sacola.";
const ADD_FAILED = "Não foi possível adicionar agora. Tente de novo.";
const BACK_LABEL = "Voltar aos prints";
const LOAD_ERROR = "Não foi possível carregar este print agora.";
const PICK_COUNTRY = "Escolha o país de entrega na lista de prints para ver este item.";
const COUNTRY_PATTERN = /^[A-Z]{2}$/;

export const Route = createFileRoute("/(site)/shop/$productId")({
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
  head: ({ loaderData }) =>
    buildShopHead(loaderData, { title: PAGE_TITLE, description: PAGE_DESCRIPTION }),
  component: ShopProductPage,
});

function ProductBody({ marketId, productId }: { marketId: string; productId: string }) {
  const queryClient = useQueryClient();
  const query = useQuery(shopProductQuery(marketId, productId));

  const add = async (variantId: string, quantity: number): Promise<AddOutcome> => {
    try {
      const result = await addToCart({ data: { marketId, variantId, quantity } });
      if (!result.ok) return { ok: false, message: result.message };
      await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
      return { ok: true };
    } catch {
      return { ok: false, message: ADD_FAILED };
    }
  };

  if (query.isPending) return <ShopLoading />;
  if (query.isError) return <ShopError message={LOAD_ERROR} onRetry={() => query.refetch()} />;
  const { status, product, currency } = query.data;
  if (status !== CatalogStatus.Ok) return <ShopError message={catalogStatusLabels[status]} />;
  if (!product || !currency) return <ShopError message={LOAD_ERROR} />;
  if (product.variants.length === 0) return <ShopEmpty />;
  return (
    <ProductDetail
      key={product.id}
      name={product.name}
      description={product.description}
      variants={product.variants}
      currency={currency}
      onAdd={add}
    />
  );
}

function ShopProductPage() {
  const { productId } = Route.useParams();
  const { country } = Route.useSearch();
  const markets = useShopMarkets();
  const market = markets.data?.find((item) => item.countryCode === country) ?? null;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-12">
      <Link to="/shop" search={{ country }} className="text-sm text-tinta underline">
        {BACK_LABEL}
      </Link>
      {markets.isPending ? <ShopLoading /> : null}
      {markets.isError ? (
        <ShopError message={LOAD_ERROR} onRetry={() => markets.refetch()} />
      ) : null}
      {markets.data && !market ? <p className="text-tinta-suave">{PICK_COUNTRY}</p> : null}
      {market ? <ProductBody marketId={market.id} productId={productId} /> : null}
    </main>
  );
}
