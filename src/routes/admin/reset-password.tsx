import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { AuthShell, Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { firstIssue, resetPasswordSchema } from "@/lib/auth/schemas";
import { getAuthState } from "@/lib/auth/session.functions";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/reset-password")({
  head: adminHead("Nova palavra-passe"),
  beforeLoad: async () => {
    const auth = await getAuthState();
    if (!auth.user) throw redirect({ to: "/admin/recover-password" });
  },
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) return setError(firstIssue(parsed.error));

    setBusy(true);
    const { error: authError } = await getSupabaseBrowserClient().auth.updateUser({
      password: parsed.data.password,
    });
    setBusy(false);

    if (authError) {
      setError("Não foi possível guardar a nova palavra-passe. Peça uma nova ligação.");
      return;
    }
    await router.navigate({ to: "/admin" });
  }

  return (
    <AuthShell
      title="Nova palavra-passe"
      description="Escolha uma palavra-passe com pelo menos 10 caracteres."
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="password"
          label="Nova palavra-passe"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Field
          id="confirmPassword"
          label="Repita a palavra-passe"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        <FormError message={error} />
        <Button type="submit" className="h-11 w-full md:h-10" disabled={busy}>
          {busy ? "A guardar…" : "Guardar"}
        </Button>
      </form>
    </AuthShell>
  );
}
