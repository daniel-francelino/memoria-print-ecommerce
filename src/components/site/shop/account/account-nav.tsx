import { Link, useRouterState } from "@tanstack/react-router";
import { skipToken, useQuery } from "@tanstack/react-query";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

const activeLinkProps = {
  "aria-current": "page",
  className: "font-semibold text-tinta no-underline",
} as const;

const SETTINGS_PATH = "/account/settings";
const ADDRESSES_PATH = "/account/addresses";

const isSettingsArea = (pathname: string) =>
  pathname === ADDRESSES_PATH ||
  pathname.startsWith(`${ADDRESSES_PATH}/`) ||
  pathname === SETTINGS_PATH ||
  pathname.startsWith(`${SETTINGS_PATH}/`);

const itemClass = cn(shopMutedLinkClass, "shrink-0 snap-start whitespace-nowrap");

export function AccountNav() {
  const texts = useShopTexts().account.nav;
  const favoritesLabel = useShopTexts().favorites.navLabel;
  const supportLabel = useShopTexts().support.navLabel;
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const settingsActive = isSettingsArea(pathname);
  const cachedSession = useQuery<AccountSessionView>({
    queryKey: [QueryKey.AccountSession],
    queryFn: skipToken,
  });

  if (cachedSession.data?.signedIn === false) return null;

  return (
    <div className="border-b border-borda pb-2">
      <nav
        aria-label={texts.label}
        className="-mx-1 flex snap-x snap-mandatory items-center gap-x-5 overflow-x-auto px-1 py-1"
      >
        <Link
          to="/$lang/account"
          params={{ lang }}
          activeOptions={{ exact: true }}
          activeProps={activeLinkProps}
          className={itemClass}
        >
          {texts.orders}
        </Link>
        <Link
          to="/$lang/account/favorites"
          params={{ lang }}
          activeProps={activeLinkProps}
          className={itemClass}
        >
          {favoritesLabel}
        </Link>
        <Link
          to="/$lang/account/support"
          params={{ lang }}
          activeProps={activeLinkProps}
          className={itemClass}
        >
          {supportLabel}
        </Link>
        <Link
          to="/$lang/account/settings"
          params={{ lang }}
          {...(settingsActive ? activeLinkProps : {})}
          className={cn(itemClass, settingsActive && activeLinkProps.className)}
        >
          {texts.settings}
        </Link>
      </nav>
    </div>
  );
}
