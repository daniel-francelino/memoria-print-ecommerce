import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";

import { AuthShell } from "@/components/admin/auth-shell";
import { adminHead } from "@/lib/auth/head";
import { safeRedirect } from "@/lib/auth/redirect";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/callback")({
  head: adminHead("A validar"),
  validateSearch: z.object({ next: z.string().optional().catch(undefined) }),
  component: CallbackPage,
});

/**
 * Landing page for the links sent by email (confirmation and recovery). The Supabase
 * client swaps the code in the URL for a session; here we only wait for it.
 */
function CallbackPage() {
  const router = useRouter();
  const { next } = Route.useSearch();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function waitForSession() {
      const { data } = await getSupabaseBrowserClient().auth.getSession();
      if (cancelled) return;
      if (data.session) router.history.push(safeRedirect(next));
      else setFailed(true);
    }

    void waitForSession();
    return () => {
      cancelled = true;
    };
  }, [router, next]);

  return (
    <AuthShell
      title={failed ? "Ligação inválida" : "A validar…"}
      description={
        failed
          ? "A ligação expirou ou foi aberta noutro navegador. Abra-a no mesmo navegador onde fez o pedido, ou peça uma nova."
          : undefined
      }
      footer={
        failed ? (
          <Link to="/admin/login" className="text-primary underline-offset-4 hover:underline">
            Ir para o início de sessão
          </Link>
        ) : undefined
      }
    >
      {failed ? null : <p className="text-sm text-muted-foreground">Um momento.</p>}
    </AuthShell>
  );
}
