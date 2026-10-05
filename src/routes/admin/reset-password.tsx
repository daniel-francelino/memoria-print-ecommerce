import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";

import { AuthShell, FormError, PasswordField } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { resetPasswordSchema } from "@/lib/auth/schemas";
import { focusFirstInvalid, zodFieldErrors } from "@/lib/forms";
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setFieldErrors({});

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }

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
      <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
        <PasswordField
          id="password"
          label="Nova palavra-passe"
          required
          hint="Mínimo de 10 caracteres."
          error={fieldErrors["password"]}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <PasswordField
          id="confirmPassword"
          label="Repita a palavra-passe"
          required
          error={fieldErrors["confirmPassword"]}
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
