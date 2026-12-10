import { createFileRoute, redirect } from "@tanstack/react-router";
import { EraseAccountPanel } from "@/components/site/shop/account/erase-account-panel";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { AccountChrome } from "@/lib/site/shop/account/account-chrome";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/settings/delete")({
  staticData: { accountChrome: AccountChrome.None },
  beforeLoad: ({ context, location }) => {
    if (!context.session.signedIn || !context.session.stepUpActive) {
      throw redirect({ href: stepUpHref(context.language, location.publicHref) });
    }
  },
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.erase.title },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  component: DeletePage,
});

function DeletePage() {
  const { session } = Route.useRouteContext();
  return <EraseAccountPanel stepUpActive={session.signedIn && session.stepUpActive} />;
}
