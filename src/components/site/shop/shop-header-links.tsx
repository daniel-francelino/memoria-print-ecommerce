import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { ShoppingBag, User } from "lucide-react";
import { AccountMenu } from "@/components/site/shop/account/account-menu";
import { BagDrawer } from "@/components/site/shop/bag-drawer";
import { BAG_PULSE_CLASS, useBagPulse } from "@/components/site/shop/use-bag-pulse";
import { useCart } from "@/components/site/shop/use-cart";
import { useShopOpen } from "@/components/site/shop/use-shop-offer";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import {
  AccountRoute,
  StoreRoute,
  accountPath,
  bagPath,
  isStoreRoute,
} from "@/lib/shared/content/store-paths";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";

const bagButtonClass =
  "relative flex size-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-borda text-tinta transition-colors hover:text-terracota focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function BagBadge({ count }: { count: number }) {
  return (
    <>
      <ShoppingBag className="size-5" aria-hidden />
      {count > 0 ? (
        <span
          data-testid="bag-count"
          className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-terracota text-xs font-semibold text-areia-clara"
        >
          {count}
        </span>
      ) : null}
    </>
  );
}

function BagLink() {
  const lang = useShopLanguage();
  const texts = useShopTexts();
  const onBagPage = useRouterState({
    select: (state) => isStoreRoute(state.location.pathname, StoreRoute.Bag),
  });
  const pulsing = useBagPulse();
  const count = (useCart().data?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  const label = count > 0 ? texts.nav.bagWithCount(count) : texts.nav.bag;
  if (onBagPage) {
    return (
      <a
        href={bagPath(lang)}
        aria-label={label}
        className={cn(bagButtonClass, pulsing && BAG_PULSE_CLASS)}
      >
        <BagBadge count={count} />
      </a>
    );
  }
  return (
    <BagDrawer>
      <button
        type="button"
        aria-label={label}
        className={cn(bagButtonClass, pulsing && BAG_PULSE_CLASS)}
      >
        <BagBadge count={count} />
      </button>
    </BagDrawer>
  );
}

const SESSION_STALE_MS = 5 * 60 * 1000;

function AccountLink() {
  const lang = useShopLanguage();
  const texts = useShopTexts();
  const session = useQuery({
    queryKey: [QueryKey.AccountSession],
    queryFn: () => getAccountSession(),
    staleTime: SESSION_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const view = session.data;
  if (view?.signedIn === true) {
    return <AccountMenu email={view.email} name={view.name} triggerClassName={bagButtonClass} />;
  }
  return (
    <a
      href={accountPath(lang, AccountRoute.SignIn)}
      aria-label={texts.nav.signIn}
      data-testid="account-link"
      className={bagButtonClass}
    >
      <User className="size-5" aria-hidden />
    </a>
  );
}

export function ShopAccountLink() {
  return useShopOpen() ? <AccountLink /> : null;
}

export function ShopBagLink() {
  return useShopOpen() ? <BagLink /> : null;
}
