import type { AuthChangeEvent } from "@supabase/supabase-js";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";
import { isIntentionalSignOut } from "./use-sign-out";

export const useSessionWatch = () => {
  const router = useRouter();

  useEffect(() => {
    const { data } = getSupabaseBrowserClient().auth.onAuthStateChange((event: AuthChangeEvent) => {
      if (event !== "SIGNED_OUT" || isIntentionalSignOut()) return;

      toast.info("A sessão terminou. Inicie sessão para continuar.");
      void router.navigate({
        to: "/admin/login",
        search: { redirect: router.state.location.href },
        replace: true,
      });
    });

    return () => data.subscription.unsubscribe();
  }, [router]);
};
