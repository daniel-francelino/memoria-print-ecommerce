import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { QueryKey } from "@/lib/shared/query-keys";
import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import { signInHref } from "@/lib/site/shop/account/account-area";

export function useSessionExpiry(failed: boolean) {
  const lang = useShopLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!failed) return;
    let active = true;
    getAccountSession()
      .then((view) => {
        if (active && !view.signedIn) {
          queryClient.setQueryData([QueryKey.AccountSession], view);
          void router.navigate({ href: signInHref(lang, router.state.location.publicHref) });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [failed, lang, queryClient, router]);
}
