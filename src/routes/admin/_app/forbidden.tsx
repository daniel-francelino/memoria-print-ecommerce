import { Link, createFileRoute } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";

export const Route = createFileRoute("/admin/_app/forbidden")({
  head: adminHead("Sem acesso"),
  component: ForbiddenPage,
});

function ForbiddenPage() {
  return (
    <EmptyState
      icon={ShieldAlert}
      title="Sem acesso a esta área"
      description="O seu perfil não inclui as permissões necessárias. Se precisa de acesso, fale com a administração."
      action={
        <Button asChild>
          <Link to="/admin">Voltar ao início</Link>
        </Button>
      }
    />
  );
}
