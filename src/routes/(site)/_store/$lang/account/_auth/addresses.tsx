import { createFileRoute } from "@tanstack/react-router";
import { AddressesList } from "@/components/site/shop/account/addresses-list";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/addresses")({
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).addresses.title },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  component: AccountAddressesPage,
});

function AccountAddressesPage() {
  return <AddressesList />;
}
