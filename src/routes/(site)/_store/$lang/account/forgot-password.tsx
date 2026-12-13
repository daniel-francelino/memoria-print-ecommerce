import { createFileRoute } from "@tanstack/react-router";
import { AccountShell } from "@/components/site/shop/account/account-shell";
import { ForgotPasswordForm } from "@/components/site/shop/account/forgot-password-form";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { parseReturnToSearch } from "@/lib/site/shop/account/account-auth-flow";
import { redirectWhenSignedIn } from "@/lib/site/shop/account/account-public-guard";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/forgot-password")({
  validateSearch: parseReturnToSearch,
  beforeLoad: ({ search, context }) => redirectWhenSignedIn(context.language, search.returnTo),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.forgot },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const texts = useShopTexts().account;
  const { returnTo } = Route.useSearch();
  return (
    <AccountShell heading={texts.heading.forgot} lead={texts.lead.forgot}>
      <ForgotPasswordForm returnTo={returnTo} />
    </AccountShell>
  );
}
