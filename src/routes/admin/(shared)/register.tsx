import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";

import { AuthShell, Field, FormError, PasswordField } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { adminHead } from "@/lib/shared/auth/head";
import { registerSchema } from "@/lib/shared/auth/schemas";
import { focusFirstInvalid, zodFieldErrors } from "@/lib/shared/forms";
import { getAuthState } from "@/lib/shared/auth/session.functions";
import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";

export const Route = createFileRoute("/admin/(shared)/register")({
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setFieldErrors({});

    const parsed = registerSchema.safeParse({ name, username, email, password, confirmPassword });
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    const supabase = getSupabaseBrowserClient();

    const { data: available } = await supabase.rpc("username_available", {
      p_username: parsed.data.username,
    });
    if (available === false) {
      setBusy(false);
      setFieldErrors({ username: "Este nome de usuário já está em uso. Escolha outro." });
      focusFirstInvalid(formRef.current);
      return;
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
          ? "Senha demasiado fraca. Escolha outra."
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
      description="Crie a sua conta. Depois de confirmar o email, a equipe analisa o pedido e atribui o perfil adequado a você."
      footer={
        <>
          Já tem conta?{" "}
          <Link to="/admin/login" className="text-primary underline-offset-4 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="name"
          label="Nome"
          required
          error={fieldErrors["name"]}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          id="username"
          label="Nome de usuário"
          required
          hint="3 a 30 caracteres: letras minúsculas, números, ponto, hífen ou sublinhado."
          error={fieldErrors["username"]}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <Field
          id="email"
          label="Email"
          required
          error={fieldErrors["email"]}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          id="password"
          label="Senha"
          required
          hint="Mínimo de 10 caracteres."
          error={fieldErrors["password"]}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <PasswordField
          id="confirmPassword"
          label="Repita a senha"
          required
          error={fieldErrors["confirmPassword"]}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
        <FormError message={error} />
        <Button type="submit" className="h-11 w-full md:h-10" disabled={busy}>
          {busy ? "Criando conta…" : "Criar conta"}
        </Button>
      </form>
    </AuthShell>
  );
}
