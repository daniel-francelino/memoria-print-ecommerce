import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { QueryKey } from "@/lib/shared/query-keys";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import { signInHref } from "@/lib/site/shop/account/account-area";

export function useSessionExpiry(failed: boolean) {
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!failed) return;
    let active = true;
    getAccountSession()
      .then((view) => {
        if (active && !view.signedIn) {
          queryClient.setQueryData([QueryKey.AccountSession], view);
          void router.navigate({ href: signInHref(router.state.location.href) });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [failed, queryClient, router]);
}
