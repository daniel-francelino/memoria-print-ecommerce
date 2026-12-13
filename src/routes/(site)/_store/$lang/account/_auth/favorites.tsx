import { createFileRoute } from "@tanstack/react-router";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { FavoritesList } from "@/components/site/shop/account/favorites-list";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/favorites")({
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).favorites.title },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  component: AccountFavoritesPage,
});

function AccountFavoritesPage() {
  const texts = useShopTexts().favorites;
  return (
    <AccountShell heading={texts.heading} lead={texts.lead} width={AccountShellWidth.App}>
      <FavoritesList />
    </AccountShell>
  );
}
