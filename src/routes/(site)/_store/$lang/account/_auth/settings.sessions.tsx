import { createFileRoute } from "@tanstack/react-router";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { SessionsPanel } from "@/components/site/shop/account/sessions-panel";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { AccountChrome } from "@/lib/site/shop/account/account-chrome";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/settings/sessions")({
  staticData: { accountChrome: AccountChrome.None },
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.sessions.title },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  component: SessionsPage,
});

function SessionsPage() {
  const texts = useShopTexts().account.sessions;
  const { session } = Route.useRouteContext();
  return (
    <AccountShell heading={texts.heading} lead={texts.lead} width={AccountShellWidth.App}>
      <SessionsPanel stepUpActive={session.signedIn && session.stepUpActive} />
    </AccountShell>
  );
}
