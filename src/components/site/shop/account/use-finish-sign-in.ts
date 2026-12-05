import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { accountHref } from "@/lib/site/shop/account/account-paths";
import { QueryKey } from "@/lib/shared/query-keys";

export function useFinishSignIn() {
  const queryClient = useQueryClient();
  return useCallback(
    async (path: string) => {
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
      window.location.assign(accountHref(path));
    },
    [queryClient],
  );
}
