import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckoutForm } from "@/components/site/shop/checkout-form";
import { OrderSummary } from "@/components/site/shop/order-summary";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { shopLinkClass, shopStickyTopClass } from "@/components/site/shop/shop-styles";
import { useCart } from "@/components/site/shop/use-cart";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import { listAccountAddresses } from "@/lib/site/shop/account/account-addresses.functions";
import { prefillLoad } from "@/lib/site/shop/checkout-prefill";
import { startCheckout } from "@/lib/site/shop/checkout.functions";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { getCurrentTerms } from "@/lib/site/shop/terms.functions";
import { BAG_PATH } from "@/lib/site/shop/shop-paths";

const ROBOTS_NOINDEX = "noindex";
const SAVED_ADDRESSES_SCOPE = "checkout";

export const Route = createFileRoute("/(site)/_store/checkout")({
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).checkout.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: CheckoutPage,
});

const localesOf = (market: PublicMarket | null): string[] => {
  if (!market) return [];
  const list = market.locales.length > 0 ? market.locales : [market.defaultLocale];
  return list.filter((locale): locale is string => Boolean(locale));
};

function CheckoutPage() {
  const catalogHref = useCollectionIndexPath();
  const texts = useShopTexts();
  const cartQuery = useCart();
  const markets = useShopMarkets();
  const cart = cartQuery.data;
  const market = markets.data?.find((item) => item.id === cart?.marketId) ?? null;
  const terms = useQuery({
    queryKey: [QueryKey.ShopTerms, market?.id],
    enabled: Boolean(market),
    queryFn: async () => {
      const result = await getCurrentTerms({ data: { locales: localesOf(market) } });
      if (!result.ok) throw new Error(result.message);
      return result.terms;
    },
  });
  const saved = useQuery({
    queryKey: [QueryKey.AccountAddresses, SAVED_ADDRESSES_SCOPE],
    queryFn: () => prefillLoad(listAccountAddresses),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const pending = cartQuery.isPending || markets.isPending || (Boolean(market) && terms.isPending);
  const failed = cartQuery.isError || markets.isError || terms.isError;
  const filled = cart && cart.items.length > 0 ? cart : null;
  const empty = cartQuery.isSuccess && !filled;
  const ready = filled && market && !pending && !failed;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {empty ? null : (
        <>
          <a href={BAG_PATH} className={shopLinkClass}>
            {texts.checkout.backToBag}
          </a>
          <h1 className="font-display text-3xl text-tinta">{texts.checkout.heading}</h1>
          <p className="text-tinta-suave">{texts.checkout.lead}</p>
        </>
      )}
      {pending ? <ShopLoading variant={ShopLoadingVariant.Checkout} /> : null}
      {failed ? (
        <ShopError
          message={texts.errors.checkout}
          onRetry={() => {
            void cartQuery.refetch();
            void markets.refetch();
            void terms.refetch();
          }}
        />
      ) : null}
      {empty ? (
        <div className="flex flex-col items-start gap-3">
          <h1 className="font-display text-3xl text-tinta">{texts.checkout.empty}</h1>
          <a href={catalogHref} className={shopLinkClass}>
            {texts.cart.backToCatalog}
          </a>
        </div>
      ) : null}
      {ready ? (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <CheckoutForm
            country={filled.countryCode}
            countryName={market.name}
            terms={terms.data ?? null}
            savedAddresses={saved.data ?? []}
            onSubmit={(input) => startCheckout({ data: input })}
          />
          <div className={cn("order-first lg:order-last lg:sticky", shopStickyTopClass)}>
            <OrderSummary showLines items={filled.items} currency={filled.currency} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
