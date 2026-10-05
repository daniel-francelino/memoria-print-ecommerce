import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { AuthShell, Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { firstIssue, registerSchema } from "@/lib/auth/schemas";
import { getAuthState } from "@/lib/auth/session.functions";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/register")({
  head: adminHead("Pedir acesso"),
  beforeLoad: async () => {
    const auth = await getAuthState();
    if (auth.user) throw redirect({ to: "/admin" });
  },
  component: RegisterPage,
});

function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = registerSchema.safeParse({ name, username, email, password, confirmPassword });
    if (!parsed.success) return setError(firstIssue(parsed.error));

    setBusy(true);
    const supabase = getSupabaseBrowserClient();

    const { data: available } = await supabase.rpc("username_available", {
      p_username: parsed.data.username,
    });
    if (available === false) {
      setBusy(false);
      return setError("Este nome de utilizador já está em uso. Escolha outro.");
    }

    const { error: authError } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { name: parsed.data.name, username: parsed.data.username },
        emailRedirectTo: `${window.location.origin}/admin/callback?next=/admin`,
      },
    });
    setBusy(false);

    if (authError) {
      setError(
        authError.code === "weak_password"
          ? "Palavra-passe demasiado fraca. Escolha outra."
          : "Não foi possível criar a conta. Tente novamente dentro de instantes.",
      );
      return;
    }

    // Same response whether or not the email exists, so accounts are not revealed.
    await router.navigate({ to: "/admin/confirm-email" });
  }

  return (
    <AuthShell
      title="Pedir acesso"
      description="Crie a sua conta. Depois de confirmar o email, a equipa analisa o pedido e atribui-lhe o perfil adequado."
      footer={
        <>
          Já tem conta?{" "}
          <Link to="/admin/login" className="text-primary underline-offset-4 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="name"
          label="Nome"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          id="username"
          label="Nome de utilizador"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <Field
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          id="password"
          label="Palavra-passe (mínimo 10 caracteres)"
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
          {busy ? "A criar conta…" : "Criar conta"}
        </Button>
      </form>
    </AuthShell>
  );
}
