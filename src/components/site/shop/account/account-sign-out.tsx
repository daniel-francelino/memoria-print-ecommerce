import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { signOutAccount } from "@/lib/site/shop/account/account.functions";
import { clearAccountFlowStorage } from "@/lib/site/shop/account/account-flow-storage";
import { signInHref } from "@/lib/site/shop/account/account-area";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

const ACCOUNT_QUERY_KEYS = [
  QueryKey.AccountOrder,
  QueryKey.AccountOrders,
  QueryKey.AccountAddresses,
  QueryKey.AccountFavorites,
  QueryKey.AccountFavoriteIds,
  QueryKey.AccountSupportList,
  QueryKey.AccountSupportTicket,
];

export function useAccountSignOut() {
  const lang = useShopLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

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
    for (const key of ACCOUNT_QUERY_KEYS) queryClient.removeQueries({ queryKey: [key] });
    queryClient.setQueryData([QueryKey.ShopCart], null);
    queryClient.removeQueries({ queryKey: [QueryKey.ShopCartClaim] });
    queryClient.setQueryData([QueryKey.AccountSession], signedOut);
    await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
    await router.navigate({ href: signInHref(lang, null) });
  };

  return { signOut, busy, failed };
}
