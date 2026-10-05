import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { z } from "zod";

import { AuthShell, Field, FormError } from "@/components/admin/auth-shell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { safeRedirect } from "@/lib/auth/redirect";
import { firstIssue, loginSchema } from "@/lib/auth/schemas";
import { getAuthState } from "@/lib/auth/session.functions";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/login")({
  head: adminHead("Entrar"),
  validateSearch: z.object({ redirect: z.string().optional().catch(undefined) }),
  beforeLoad: async () => {
    const auth = await getAuthState();
    if (auth.user) throw redirect({ to: "/admin" });
  },
  component: LoginPage,
});

function LoginPage() {
  const router = useRouter();
  const search = Route.useSearch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) return setError(firstIssue(parsed.error));

    setBusy(true);
    const { error: authError } = await getSupabaseBrowserClient().auth.signInWithPassword(
      parsed.data,
    );
    if (authError) {
      setBusy(false);
      setError(
        authError.code === "email_not_confirmed"
          ? "Confirme primeiro o seu email: enviámos-lhe uma ligação."
          : "Email ou palavra-passe incorretos.",
      );
      return;
    }

    router.history.push(safeRedirect(search.redirect));
  }

  return (
    <AuthShell
      title="Entrar"
      description="Backoffice da Memoria Print."
      footer={
        <>
          Ainda não tem conta?{" "}
          <Link to="/admin/register" className="text-primary underline-offset-4 hover:underline">
            Pedir acesso
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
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
          label="Palavra-passe"
          type="password"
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
