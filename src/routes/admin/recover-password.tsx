import { Link, createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { AuthShell, Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { firstIssue, recoverSchema } from "@/lib/auth/schemas";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/recover-password")({
  head: adminHead("Recuperar palavra-passe"),
  component: RecoverPage,
});

function RecoverPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = recoverSchema.safeParse({ email });
    if (!parsed.success) return setError(firstIssue(parsed.error));

    setBusy(true);
    await getSupabaseBrowserClient().auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/admin/callback?next=/admin/reset-password`,
    });
    setBusy(false);
    // Same message whether or not the email exists.
    setSent(true);
  }

  return (
    <AuthShell
      title="Recuperar palavra-passe"
      description={
        sent
          ? "Se o email estiver registado, enviámos-lhe uma ligação para definir uma nova palavra-passe."
          : "Indique o seu email e enviamos uma ligação para definir uma nova palavra-passe."
      }
      footer={
        <Link to="/admin/login" className="text-primary underline-offset-4 hover:underline">
          Voltar a entrar
        </Link>
      }
    >
      {sent ? null : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FormError message={error} />
          <Button type="submit" className="h-11 w-full md:h-10" disabled={busy}>
            {busy ? "A enviar…" : "Enviar ligação"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
