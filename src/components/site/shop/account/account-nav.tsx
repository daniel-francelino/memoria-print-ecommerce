import { Link, useRouterState } from "@tanstack/react-router";
import { skipToken, useQuery } from "@tanstack/react-query";
import { Heart, LifeBuoy, LogOut, MapPin, Package, Settings, type LucideIcon } from "lucide-react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { useAccountSignOut } from "@/components/site/shop/account/account-sign-out";
import {
  shopButtonIconClass,
  shopNavItemActiveClass,
  shopNavItemClass,
} from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { AccountNavSection, accountNavSectionOf } from "@/lib/site/shop/account/account-chrome";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

const NavTarget = {
  Orders: "/$lang/account",
  Favorites: "/$lang/account/favorites",
  Addresses: "/$lang/account/addresses",
  Support: "/$lang/account/support",
  Settings: "/$lang/account/settings",
} as const;

type NavItem = {
  section: AccountNavSection;
  to: (typeof NavTarget)[keyof typeof NavTarget];
  label: string;
  icon: LucideIcon;
};

const SCROLL_HIDDEN_CLASS = "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

export function AccountNav() {
  const lang = useShopLanguage();
  const shopTexts = useShopTexts();
  const texts = shopTexts.account.nav;
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const activeSection = accountNavSectionOf(pathname);
  const { signOut, busy, failed } = useAccountSignOut();
  const cachedSession = useQuery<AccountSessionView>({
    queryKey: [QueryKey.AccountSession],
    queryFn: skipToken,
  });

  if (cachedSession.data?.signedIn === false) return null;

  const items: NavItem[] = [
    {
      section: AccountNavSection.Orders,
      to: NavTarget.Orders,
      label: texts.orders,
      icon: Package,
    },
    {
      section: AccountNavSection.Favorites,
      to: NavTarget.Favorites,
      label: shopTexts.favorites.navLabel,
      icon: Heart,
    },
    {
      section: AccountNavSection.Addresses,
      to: NavTarget.Addresses,
      label: shopTexts.addresses.navLabel,
      icon: MapPin,
    },
    {
      section: AccountNavSection.Support,
      to: NavTarget.Support,
      label: shopTexts.support.navLabel,
      icon: LifeBuoy,
    },
    {
      section: AccountNavSection.Settings,
      to: NavTarget.Settings,
      label: texts.settings,
      icon: Settings,
    },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <nav
        aria-label={texts.label}
        className={cn(
          "-mx-1 flex snap-x snap-mandatory items-center gap-1 overflow-x-auto px-1 py-1 lg:mx-0 lg:snap-none lg:flex-col lg:items-stretch lg:overflow-visible lg:px-0",
          SCROLL_HIDDEN_CLASS,
        )}
      >
        {items.map(({ section, to, label, icon: Icon }) => {
          const active = activeSection === section;
          return (
            <Link
              key={section}
              to={to}
              params={{ lang }}
              {...(active ? { "aria-current": "page" as const } : {})}
              className={cn(shopNavItemClass, active && shopNavItemActiveClass)}
            >
              <Icon className={shopButtonIconClass} aria-hidden />
              {label}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={busy}
          aria-busy={busy}
          className={shopNavItemClass}
        >
          <LogOut className={shopButtonIconClass} aria-hidden />
          {busy ? texts.signingOut : texts.signOut}
        </button>
      </nav>
      <AccountMessage
        message={failed ? shopTexts.account.signOutFailed : null}
        kind={AccountMessageKind.Error}
      />
    </div>
  );
}
