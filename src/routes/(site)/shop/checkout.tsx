import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckoutForm } from "@/components/site/shop/checkout-form";
import { ShopError, ShopLoading } from "@/components/site/shop/shop-states";
import { useCart } from "@/components/site/shop/use-cart";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { QueryKey } from "@/lib/shared/query-keys";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import { startCheckout } from "@/lib/site/shop/checkout.functions";
import { getCurrentTerms } from "@/lib/site/shop/terms.functions";

const PAGE_TITLE = "Pagamento | Memoria Print";
const ROBOTS_NOINDEX = "noindex";
const HEADING = "Para onde levamos seus prints?";
const LEAD = "Confirme seus dados. O pagamento acontece em um ambiente seguro, no passo seguinte.";
const EMPTY_MESSAGE = "Sua sacola está vazia.";
const BAG_LABEL = "Voltar à sacola";
const BAG_PATH = "/shop/cart";
const LOAD_ERROR = "Não foi possível carregar o pagamento agora.";

export const Route = createFileRoute("/(site)/shop/checkout")({
  head: () => ({ meta: [{ title: PAGE_TITLE }, { name: "robots", content: ROBOTS_NOINDEX }] }),
  component: CheckoutPage,
});

const localesOf = (market: PublicMarket | null): string[] => {
  if (!market) return [];
  const list = market.locales.length > 0 ? market.locales : [market.defaultLocale];
  return list.filter((locale): locale is string => Boolean(locale));
};

function CheckoutPage() {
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
  const pending = cartQuery.isPending || markets.isPending || (Boolean(market) && terms.isPending);
  const failed = cartQuery.isError || markets.isError || terms.isError;
  const filled = cart && cart.items.length > 0 ? cart : null;
  const ready = filled && market && !pending && !failed;

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-6 py-12">
      <h1 className="font-display text-3xl text-tinta">{HEADING}</h1>
      <p className="text-tinta-suave">{LEAD}</p>
      {pending ? <ShopLoading /> : null}
      {failed ? (
        <ShopError
          message={LOAD_ERROR}
          onRetry={() => {
            void cartQuery.refetch();
            void markets.refetch();
            void terms.refetch();
          }}
        />
      ) : null}
      {cartQuery.isSuccess && !filled ? <p className="text-tinta-suave">{EMPTY_MESSAGE}</p> : null}
      {ready ? (
        <CheckoutForm
          country={filled.countryCode}
          countryName={market.name}
          terms={terms.data ?? null}
          onSubmit={(input) => startCheckout({ data: input })}
        />
      ) : null}
      <a href={BAG_PATH} className="underline">
        {BAG_LABEL}
      </a>
    </main>
  );
}
