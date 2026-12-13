import { createFileRoute } from "@tanstack/react-router";
import { AccountMessage } from "@/components/site/shop/account-message";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { OrdersList } from "@/components/site/shop/account/orders-list";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { PASSWORD_SAVED_PARAM } from "@/lib/site/shop/account/account-area";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";
const SAVED_VALUE = "1";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/")({
  validateSearch: (search: Record<string, unknown>): { passwordSaved?: true } =>
    search[PASSWORD_SAVED_PARAM] === SAVED_VALUE || search[PASSWORD_SAVED_PARAM] === 1
      ? { passwordSaved: true }
      : {},
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.orders },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: AccountOrdersPage,
});

function AccountOrdersPage() {
  const texts = useShopTexts().account;
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <AccountShell
      heading={texts.orders.heading}
      lead={session.signedIn ? texts.orders.signedInAs(session.email) : undefined}
      leadClassName="lg:sr-only"
      width={AccountShellWidth.App}
    >
      <AccountMessage message={search.passwordSaved ? texts.passwordSaved : null} />
      <OrdersList />
    </AccountShell>
  );
}
