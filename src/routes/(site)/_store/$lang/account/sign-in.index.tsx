import { createFileRoute } from "@tanstack/react-router";
import { CheckoutGateBanner } from "@/components/site/shop/account/checkout-gate-banner";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { PasswordSignInForm } from "@/components/site/shop/account/password-sign-in-form";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { getGoogleAvailability } from "@/lib/site/shop/account/account-google.functions";
import { OAUTH_ERROR_PARAM, parseSignInSearch } from "@/lib/site/shop/account/account-auth-flow";
import { redirectWhenSignedIn } from "@/lib/site/shop/account/account-public-guard";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/sign-in/")({
  validateSearch: parseSignInSearch,
  beforeLoad: ({ search, context }) => redirectWhenSignedIn(context.language, search.returnTo),
  loader: () => getGoogleAvailability().catch(() => ({ available: false })),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.signIn },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: SignInPage,
});

function SignInPage() {
  const texts = useShopTexts().account;
  const { returnTo, error } = Route.useSearch();
  const google = Route.useLoaderData();
  return (
    <AccountShell heading={texts.heading.signIn} lead={texts.lead.signIn}>
      <CheckoutGateBanner returnTo={returnTo} />
      <PasswordSignInForm
        returnTo={returnTo}
        googleAvailable={google.available}
        notice={error === OAUTH_ERROR_PARAM ? texts.error.oauth : undefined}
      />
    </AccountShell>
  );
}
