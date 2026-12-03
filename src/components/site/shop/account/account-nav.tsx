import { Link, useRouter } from "@tanstack/react-router";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopMutedLinkClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { QueryKey } from "@/lib/shared/query-keys";
import { signOutAccount } from "@/lib/site/shop/account/account.functions";
import { clearAccountFlowStorage } from "@/lib/site/shop/account/account-flow-storage";
import { signInHref } from "@/lib/site/shop/account/account-area";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

const activeLinkProps = { "aria-current": "page", className: "text-tinta no-underline" } as const;

export function AccountNav() {
  const texts = useShopTexts().account.nav;
  const failedText = useShopTexts().account.signOutFailed;
  const favoritesLabel = useShopTexts().favorites.navLabel;
  const addressesLabel = useShopTexts().addresses.navLabel;
  const supportLabel = useShopTexts().support.navLabel;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const cachedSession = useQuery<AccountSessionView>({
    queryKey: [QueryKey.AccountSession],
    queryFn: skipToken,
  });

  const signOut = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await signOutAccount();
    } catch {
      setBusy(false);
      setFailed(true);
      return;
    }
    const signedOut: AccountSessionView = { signedIn: false };
    clearAccountFlowStorage();
    queryClient.removeQueries({ queryKey: [QueryKey.AccountOrder] });
    queryClient.removeQueries({ queryKey: [QueryKey.AccountOrders] });
    queryClient.removeQueries({ queryKey: [QueryKey.AccountAddresses] });
    queryClient.removeQueries({ queryKey: [QueryKey.AccountFavorites] });
    queryClient.removeQueries({ queryKey: [QueryKey.AccountFavoriteIds] });
    queryClient.removeQueries({ queryKey: [QueryKey.AccountSupportList] });
    queryClient.removeQueries({ queryKey: [QueryKey.AccountSupportTicket] });
    queryClient.setQueryData([QueryKey.AccountSession], signedOut);
    await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
    await router.navigate({ href: signInHref(null) });
  };

  if (cachedSession.data?.signedIn === false) return null;

  return (
    <div className="flex flex-col gap-2 border-b border-borda pb-2">
      <nav aria-label={texts.label} className="flex flex-wrap items-center gap-x-6">
        <Link
          to="/account"
          activeOptions={{ exact: true }}
          activeProps={activeLinkProps}
          className={shopMutedLinkClass}
        >
          {texts.orders}
        </Link>
        <Link to="/account/favorites" activeProps={activeLinkProps} className={shopMutedLinkClass}>
          {favoritesLabel}
        </Link>
        <Link to="/account/addresses" activeProps={activeLinkProps} className={shopMutedLinkClass}>
          {addressesLabel}
        </Link>
        <Link to="/account/support" activeProps={activeLinkProps} className={shopMutedLinkClass}>
          {supportLabel}
        </Link>
        <Link to="/account/settings" activeProps={activeLinkProps} className={shopMutedLinkClass}>
          {texts.settings}
        </Link>
        <button
          type="button"
          onClick={signOut}
          disabled={busy}
          className={cn(shopMutedLinkClass, "min-w-11 justify-center")}
        >
          {texts.signOut}
        </button>
      </nav>
      <AccountMessage message={failed ? failedText : null} kind={AccountMessageKind.Error} />
    </div>
  );
}
