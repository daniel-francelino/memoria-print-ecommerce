import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { logError } from "@/lib/shared/logger";
import { CheckoutForm } from "@/components/site/shop/checkout-form";
import { CheckoutSummaryToggle } from "@/components/site/shop/checkout-summary-toggle";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { shopLinkClass } from "@/components/site/shop/shop-styles";
import { useCart } from "@/components/site/shop/use-cart";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { termsLocalesFor } from "@/lib/site/shop/market-language";
import {
  createAccountAddress,
  listAccountAddresses,
} from "@/lib/site/shop/account/account-addresses.functions";
import { localisedFailure } from "@/lib/site/shop/checkout-errors";
import { applyProfileOutcome } from "@/lib/site/shop/account/account-profile-form";
import { saveAccountProfile } from "@/lib/site/shop/account/account-profile.functions";
import type { AccountAddressInput } from "@/lib/site/shop/account/account-addresses-types";
import type { AccountProfile } from "@/lib/site/shop/account/account-profile-types";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";
import { prefillLoad } from "@/lib/site/shop/checkout-prefill";
import { claimCart } from "@/lib/site/shop/cart.functions";
import { startCheckout } from "@/lib/site/shop/checkout.functions";
import { guardCheckout } from "@/lib/site/shop/account/account-public-guard";
import { checkoutSignInHref } from "@/lib/site/shop/account/account-paths";
import { takeCheckoutGate } from "@/lib/site/shop/account/checkout-gate-flag";
import type { CheckoutStart } from "@/lib/site/shop/checkout-types";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { getCurrentTerms } from "@/lib/site/shop/terms.functions";

const ROBOTS_NOINDEX = "noindex";
const SAVED_ADDRESSES_SCOPE = "checkout";

export const Route = createFileRoute("/(site)/_store/$lang/checkout")({
  beforeLoad: ({ context }) => guardCheckout(context.language),
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).checkout.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const catalogHref = useCollectionIndexPath();
  const texts = useShopTexts();
  const language = useShopLanguage();
  const { profile, version } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const cartQuery = useCart();
  const claim = useQuery({
    queryKey: [QueryKey.ShopCartClaim],
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await claimCart({ data: { viaGate: takeCheckoutGate() } });
      if (result.ok) queryClient.setQueryData([QueryKey.ShopCart], result.cart);
      else if (result.code === "account_required")
        window.location.assign(checkoutSignInHref(language));
      return result;
    },
  });
  const claimed = claim.data?.ok ? claim.data : null;
  const claimFailure = claim.data && !claim.data.ok ? claim.data : null;
  const submitCheckout = async (input: CheckoutStart) => {
    const outcome = await startCheckout({ data: input });
    if (outcome.ok) return outcome;
    logError("[checkout]", {
      code: outcome.code,
      diagnostic: "diagnostic" in outcome ? outcome.diagnostic : null,
    });
    if (outcome.code === "account_required") {
      window.location.assign(checkoutSignInHref(language));
    }
    if (outcome.code === "cart_changed") {
      await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
    }
    return { ...outcome, message: localisedFailure(outcome, texts.errors) };
  };
  const saveProfile = async (payload: AccountProfile): Promise<boolean> => {
    try {
      const outcome = await saveAccountProfile({ data: { ...payload, version } });
      if (!outcome.ok) return false;
      queryClient.setQueryData<AccountSessionView>([QueryKey.AccountSession], (latest) =>
        applyProfileOutcome(latest, outcome),
      );
      return true;
    } catch {
      return false;
    }
  };
  const saveAddress = async (input: AccountAddressInput): Promise<boolean> => {
    try {
      const outcome = await createAccountAddress({ data: input });
      if (outcome.ok) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountAddresses] });
      }
      return outcome.ok;
    } catch {
      return false;
    }
  };
  const markets = useShopMarkets();
  const cart = cartQuery.data;
  const market = markets.data?.find((item) => item.id === cart?.marketId) ?? null;
  const termsLocales = termsLocalesFor(market, language);
  const terms = useQuery({
    queryKey: [QueryKey.ShopTerms, market?.id, termsLocales],
    enabled: Boolean(market),
    queryFn: async () => {
      const result = await getCurrentTerms({ data: { locales: termsLocales } });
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
          <h1 className="font-display text-3xl text-tinta">{texts.checkout.heading}</h1>
          <p className="text-tinta-suave">{texts.checkout.lead}</p>
        </>
      )}
      {claimed && claimed.merged > 0 ? (
        <p role="status" className="text-sm text-tinta-suave">
          {texts.checkoutGate.mergedNotice(claimed.merged)}
        </p>
      ) : null}
      {claimed && claimed.dropped > 0 ? (
        <p role="status" className="text-sm text-tinta-suave">
          {texts.checkoutGate.droppedNotice(claimed.dropped)}
        </p>
      ) : null}
      {claimFailure && claimFailure.code !== "account_required" ? (
        <p role="alert" className="text-sm text-terracota-escura">
          {localisedFailure(claimFailure, texts.errors)}
        </p>
      ) : null}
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
        <CheckoutForm
          country={filled.countryCode}
          countryName={market.name}
          items={filled.items}
          currency={filled.currency}
          terms={terms.data ?? null}
          savedAddresses={saved.data ?? []}
          profile={profile}
          onSaveProfile={saveProfile}
          onSaveAddress={saveAddress}
          submitBlocked={claim.isPending}
          quoteEnabled={!claim.isPending}
          onSubmit={submitCheckout}
          summary={(action, shipping) => (
            <CheckoutSummaryToggle
              items={filled.items}
              currency={filled.currency}
              shipping={shipping}
            >
              {action}
            </CheckoutSummaryToggle>
          )}
        />
      ) : null}
    </div>
  );
}
