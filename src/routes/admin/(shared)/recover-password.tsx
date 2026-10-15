import { Link, createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { AuthShell, Field, FormError } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { adminHead } from "@/lib/shared/auth/head";
import { firstIssue, recoverSchema } from "@/lib/shared/auth/schemas";
import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";

export const Route = createFileRoute("/admin/(shared)/recover-password")({
  head: adminHead("Recuperar senha"),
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
      title="Recuperar senha"
      description={
        sent
          ? "Se o email estiver registrado, enviamos um link para você definir uma nova senha."
          : "Indique o seu email e enviamos um link para definir uma nova senha."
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
            {busy ? "Enviando…" : "Enviar link"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
