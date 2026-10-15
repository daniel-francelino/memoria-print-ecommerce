import { createFileRoute, redirect } from "@tanstack/react-router";

import { AuthShell } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { adminHead } from "@/lib/shared/auth/head";
import { blockedDestination } from "@/lib/shared/auth/redirect";
import { getAuthState } from "@/lib/shared/auth/session.functions";
import { useSignOut } from "@/lib/shared/auth/use-sign-out";

export const Route = createFileRoute("/admin/(shared)/access-denied")({
  head: adminHead("Acesso indisponível"),
  beforeLoad: async () => {
    const auth = await getAuthState();
    const destination = blockedDestination(auth);
    if (destination === null) throw redirect({ to: "/admin" });
    if (destination !== "/admin/access-denied") throw redirect({ to: destination });
    return { auth };
  },
  component: DeniedPage,
});

function DeniedPage() {
  const signOut = useSignOut();
  const { auth } = Route.useRouteContext();
  const suspended = auth.profile?.status === "suspended";

  return (
    <AuthShell
      title={suspended ? "Acesso suspenso" : "Pedido recusado"}
      description={
        suspended
          ? "O acesso desta conta está suspenso. Fale com a equipe para o reativar."
          : "Não foi possível aprovar o acesso a esta conta. Se acha que é um engano, fale com a equipe."
      }
    >
      <Button variant="outline" className="h-11 w-full md:h-10" onClick={signOut}>
        Terminar sessão
      </Button>
    </AuthShell>
  );
}
