import { resetAuthCache } from "./auth-cache";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";

let intentional = false;

/** True while the user is signing out on purpose (so the session watcher stays quiet). */
export const isIntentionalSignOut = () => intentional;

export const useSignOut = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useCallback(async () => {
    intentional = true;
    try {
      await getSupabaseBrowserClient().auth.signOut();
      queryClient.clear();
      resetAuthCache();
      await router.navigate({ to: "/admin/login", replace: true });
    } finally {
      intentional = false;
    }
  }, [router, queryClient]);
};
