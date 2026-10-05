import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const useSignOut = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useCallback(async () => {
    await getSupabaseBrowserClient().auth.signOut();
    queryClient.clear();
    await router.navigate({ to: "/admin/login", replace: true });
  }, [router, queryClient]);
};
