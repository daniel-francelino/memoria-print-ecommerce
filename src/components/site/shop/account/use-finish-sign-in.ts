import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";

export function useFinishSignIn() {
  const queryClient = useQueryClient();
  return useCallback(
    async (path: string) => {
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
      window.location.assign(path);
    },
    [queryClient],
  );
}
