import { createFileRoute } from "@tanstack/react-router";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { PasswordSignInForm } from "@/components/site/shop/account/password-sign-in-form";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { parseReturnToSearch } from "@/lib/site/shop/account/account-auth-flow";
import { redirectWhenSignedIn } from "@/lib/site/shop/account/account-public-guard";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/sign-in/password")({
  validateSearch: parseReturnToSearch,
  beforeLoad: ({ search, context }) => redirectWhenSignedIn(context.language, search.returnTo),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.password },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: PasswordPage,
});

function PasswordPage() {
  const texts = useShopTexts().account;
  const { returnTo } = Route.useSearch();
  return (
    <AccountShell heading={texts.heading.password} lead={texts.lead.password}>
      <PasswordSignInForm returnTo={returnTo} />
    </AccountShell>
  );
}
