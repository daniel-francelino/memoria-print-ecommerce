import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";

import { AuthShell } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { adminHead } from "@/lib/shared/auth/head";
import { blockedDestination } from "@/lib/shared/auth/redirect";
import { getAuthState } from "@/lib/shared/auth/session.functions";
import { useSignOut } from "@/lib/shared/auth/use-sign-out";

export const Route = createFileRoute("/admin/(shared)/pending")({
  head: adminHead("À espera de aprovação"),
  beforeLoad: async () => {
    const auth = await getAuthState();
    const destination = blockedDestination(auth);
    if (destination === null) throw redirect({ to: "/admin" });
    if (destination !== "/admin/pending") throw redirect({ to: destination });
    return { auth };
  },
  component: PendingPage,
});

function PendingPage() {
  const router = useRouter();
  const signOut = useSignOut();
  const { auth } = Route.useRouteContext();

  return (
    <AuthShell
      title="O seu pedido está sendo analisado"
      description={`Obrigado pelo registro${auth.profile?.name ? `, ${auth.profile.name}` : ""}. A conta está sendo analisada pela equipe — assim que for aprovada, poderá entrar.`}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button className="h-11 flex-1 md:h-10" onClick={() => router.invalidate()}>
          Verificar de novo
        </Button>
        <Button variant="outline" className="h-11 flex-1 md:h-10" onClick={signOut}>
          Terminar sessão
        </Button>
      </div>
    </AuthShell>
  );
}
