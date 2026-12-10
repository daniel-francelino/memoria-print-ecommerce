import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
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

export function AccountSignOutButton() {
  const lang = useShopLanguage();
  const texts = useShopTexts().account;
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
    queryClient.setQueryData([QueryKey.AccountSession], signedOut);
    await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
    await router.navigate({ href: signInHref(lang, null) });
  };

  return (
    <div className="flex flex-col items-start gap-2 border-t border-borda pt-6">
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={busy}
        aria-busy={busy}
        className={shopSecondaryButtonClass}
      >
        {busy ? texts.nav.signingOut : texts.nav.signOut}
      </button>
      <AccountMessage
        message={failed ? texts.signOutFailed : null}
        kind={AccountMessageKind.Error}
      />
    </div>
  );
}
