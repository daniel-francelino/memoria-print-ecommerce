import { Link } from "@tanstack/react-router";
import { Heart, LifeBuoy, LogOut, Package, Settings, User, type LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { useAccountSignOut } from "@/components/site/shop/account/account-sign-out";
import { shopButtonIconClass } from "@/components/site/shop/shop-styles";
import {
  profileGreetingOf,
  profileInitialsOf,
  type ProfileName,
} from "@/lib/site/shop/account/account-greeting";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";

const ITEM_CLASS = "min-h-11 cursor-pointer gap-2 rounded-md px-3 text-sm text-tinta";
const ACCOUNT_LINK_TEST_ID = "account-link";

const MenuTarget = {
  Orders: "/$lang/account",
  Favorites: "/$lang/account/favorites",
  Support: "/$lang/account/support",
  Settings: "/$lang/account/settings",
} as const;

type MenuLink = {
  to: (typeof MenuTarget)[keyof typeof MenuTarget];
  label: string;
  icon: LucideIcon;
};

export function AccountMenu({
  email,
  profile,
  triggerClassName,
}: {
  email: string;
  profile: ProfileName;
  triggerClassName: string;
}) {
  const lang = useShopLanguage();
  const texts = useShopTexts();
  const { signOut, busy, failed } = useAccountSignOut();
  const first = profileGreetingOf(profile, email);
  const initials = profileInitialsOf(profile);
  const greeting =
    first === email ? texts.account.header.greeting : texts.account.header.greetingNamed(first);
  const links: MenuLink[] = [
    { to: MenuTarget.Orders, label: texts.account.nav.orders, icon: Package },
    { to: MenuTarget.Favorites, label: texts.favorites.navLabel, icon: Heart },
    { to: MenuTarget.Support, label: texts.support.navLabel, icon: LifeBuoy },
    { to: MenuTarget.Settings, label: texts.account.nav.settings, icon: Settings },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={texts.nav.account}
          data-testid={ACCOUNT_LINK_TEST_ID}
          className={triggerClassName}
        >
          {initials ? (
            <span aria-hidden className="text-sm font-semibold leading-none">
              {initials}
            </span>
          ) : (
            <User className="size-5" aria-hidden />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        collisionPadding={8}
        className="w-64 max-w-[calc(100vw-1rem)] rounded-xl border-borda bg-areia-clara p-2"
      >
        <DropdownMenuLabel className="flex flex-col gap-0.5 px-3 py-2 font-normal">
          <span
            title={first === email ? undefined : (profile.name ?? undefined)}
            className="min-w-0 truncate font-display text-base text-tinta"
          >
            {greeting}
          </span>
          <span className="break-all text-xs text-tinta-suave">{email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="mx-0 bg-borda" />
        {links.map(({ to, label, icon: Icon }) => (
          <DropdownMenuItem key={to} asChild className={ITEM_CLASS}>
            <Link to={to} params={{ lang }}>
              <Icon className={shopButtonIconClass} aria-hidden />
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="mx-0 bg-borda" />
        <DropdownMenuItem
          disabled={busy}
          onSelect={(event) => {
            event.preventDefault();
            void signOut();
          }}
          className={ITEM_CLASS}
        >
          <LogOut className={shopButtonIconClass} aria-hidden />
          {busy ? texts.account.nav.signingOut : texts.account.nav.signOut}
        </DropdownMenuItem>
        {failed ? (
          <AccountMessage
            message={texts.account.signOutFailed}
            kind={AccountMessageKind.Error}
            className="px-3 py-2"
          />
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
