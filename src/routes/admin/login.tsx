import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";

import { AuthShell, Field, FormError, PasswordField } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { safeRedirect } from "@/lib/auth/redirect";
import { loginSchema } from "@/lib/auth/schemas";
import { focusFirstInvalid, zodFieldErrors } from "@/lib/forms";
import { getAuthState } from "@/lib/auth/session.functions";
import { signIn } from "@/lib/auth/login.functions";

export const Route = createFileRoute("/admin/login")({
  head: adminHead("Entrar"),
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: async () => {
    const auth = await getAuthState();
    if (auth.user) throw redirect({ to: "/admin" });
  },
  component: LoginPage,
});

const loginErrors = {
  invalid: "Email, nome de utilizador ou palavra-passe incorretos.",
  email_not_confirmed: "Confirme primeiro o seu email: enviámos-lhe uma ligação.",
  rate_limited: "Demasiadas tentativas. Aguarde um momento e tente de novo.",
  unavailable:
    "Não foi possível iniciar sessão neste momento. Tente novamente dentro de instantes.",
} as const;

function LoginPage() {
  const router = useRouter();
  const search = Route.useSearch();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setFieldErrors({});

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    const result = await signIn({ data: parsed.data });
    if (!result.ok) {
      setBusy(false);
      setError(loginErrors[result.reason]);
      return;
    }

    router.history.push(safeRedirect(search.redirect));
  }

  return (
    <AuthShell
      title="Entrar"
      description="Backoffice da Memoria Print. Use o seu email ou o seu nome de utilizador."
      footer={
        <>
          Ainda não tem conta?{" "}
          <Link to="/admin/register" className="text-primary underline-offset-4 hover:underline">
            Pedir acesso
          </Link>
        </>
      }
    >
      <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="identifier"
          label="Email ou nome de utilizador"
          required
          error={fieldErrors["identifier"]}
          autoComplete="username"
          autoFocus
          autoCapitalize="none"
          spellCheck={false}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <PasswordField
          id="password"
          label="Palavra-passe"
          required
          error={fieldErrors["password"]}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError message={error} />
        <Button type="submit" className="h-11 w-full md:h-10" disabled={busy}>
          {busy ? "A entrar…" : "Entrar"}
        </Button>
        <p className="text-center text-sm">
          <Link
            to="/admin/recover-password"
            className="text-muted-foreground underline-offset-4 hover:underline"
          >
            Esqueci-me da palavra-passe
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
