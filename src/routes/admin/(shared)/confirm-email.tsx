import { Link, createFileRoute } from "@tanstack/react-router";

import { AuthShell } from "@/components/shared/admin/auth-shell";
import { adminHead } from "@/lib/shared/auth/head";

export const Route = createFileRoute("/admin/(shared)/confirm-email")({
  head: adminHead("Confirmar email"),
  component: ConfirmEmailPage,
});

function ConfirmEmailPage() {
  return (
    <AuthShell
      title="Verifique o seu email"
      description="Enviamos um link para confirmar a conta. Abra no mesmo navegador onde fez o pedido."
      footer={
        <Link to="/admin/login" className="text-primary underline-offset-4 hover:underline">
          Voltar a entrar
        </Link>
      }
    >
      <p className="text-sm text-muted-foreground">
        Depois de confirmar, a equipe analisa o pedido. Só poderá usar o backoffice quando o acesso
        for aprovado.
      </p>
    </AuthShell>
  );
}
