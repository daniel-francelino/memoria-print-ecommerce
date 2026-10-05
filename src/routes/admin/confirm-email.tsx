import { Link, createFileRoute } from "@tanstack/react-router";

import { AuthShell } from "@/components/admin/auth-shell";
import { adminHead } from "@/lib/auth/head";

export const Route = createFileRoute("/admin/confirm-email")({
  head: adminHead("Confirmar email"),
  component: ConfirmEmailPage,
});

function ConfirmEmailPage() {
  return (
    <AuthShell
      title="Verifique o seu email"
      description="Enviámos uma ligação para confirmar a conta. Abra-a no mesmo navegador onde fez o pedido."
      footer={
        <Link to="/admin/login" className="text-primary underline-offset-4 hover:underline">
          Voltar a entrar
        </Link>
      }
    >
      <p className="text-sm text-muted-foreground">
        Depois de confirmar, a equipa analisa o pedido. Só poderá usar o backoffice quando o acesso
        for aprovado.
      </p>
    </AuthShell>
  );
}
