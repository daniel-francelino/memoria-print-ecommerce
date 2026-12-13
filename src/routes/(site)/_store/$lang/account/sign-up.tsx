import { createFileRoute } from "@tanstack/react-router";
import { CheckoutGateBanner } from "@/components/site/shop/account/checkout-gate-banner";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { SignInChooser, SignInChooserMode } from "@/components/site/shop/account/sign-in-chooser";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { getGoogleAvailability } from "@/lib/site/shop/account/account-google.functions";
import { parseReturnToSearch } from "@/lib/site/shop/account/account-auth-flow";
import { redirectWhenSignedIn } from "@/lib/site/shop/account/account-public-guard";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/sign-up")({
  validateSearch: parseReturnToSearch,
  beforeLoad: ({ search, context }) => redirectWhenSignedIn(context.language, search.returnTo),
  loader: () => getGoogleAvailability().catch(() => ({ available: false })),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.signUp },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: SignUpPage,
});

function SignUpPage() {
  const texts = useShopTexts().account;
  const { returnTo } = Route.useSearch();
  const google = Route.useLoaderData();
  return (
    <AccountShell heading={texts.heading.signUp} lead={texts.lead.signUp}>
      <CheckoutGateBanner returnTo={returnTo} />
      <SignInChooser
        mode={SignInChooserMode.SignUp}
        returnTo={returnTo}
        googleAvailable={google.available}
      />
    </AccountShell>
  );
}
