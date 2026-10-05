import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { Field, FormError } from "@/components/admin/auth-shell";
import { NotificationPreferences } from "@/components/notifications/notification-preferences";
import { Button } from "@/components/ui/button";
import { firstIssue, profileNameSchema, resetPasswordSchema } from "@/lib/auth/schemas";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/_app/profile")({
  component: ProfilePage,
});

function ProfilePage() {
  const { auth } = Route.useRouteContext();
  const router = useRouter();

  const [name, setName] = useState(auth.profile?.name ?? "");
  const [nameMsg, setNameMsg] = useState<{ error: boolean; text: string } | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdMsg, setPwdMsg] = useState<{ error: boolean; text: string } | null>(null);

  async function saveName(event: FormEvent) {
    event.preventDefault();
    setNameMsg(null);
    const parsed = profileNameSchema.safeParse({ name });
    if (!parsed.success) return setNameMsg({ error: true, text: firstIssue(parsed.error) });

    const { error } = await getSupabaseBrowserClient()
      .from("profiles")
      .update({ name: parsed.data.name })
      .eq("id", auth.user?.id ?? "");

    if (error) return setNameMsg({ error: true, text: "Não foi possível guardar o nome." });
    setNameMsg({ error: false, text: "Nome guardado." });
    await router.invalidate();
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setPwdMsg(null);
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) return setPwdMsg({ error: true, text: firstIssue(parsed.error) });

    const { error } = await getSupabaseBrowserClient().auth.updateUser({
      password: parsed.data.password,
    });
    if (error) return setPwdMsg({ error: true, text: "Não foi possível alterar a palavra-passe." });

    setPassword("");
    setConfirmPassword("");
    setPwdMsg({ error: false, text: "Palavra-passe alterada." });
  }

  return (
    <div className="max-w-lg space-y-8">
      <div>
        <h1 className="font-display text-3xl text-foreground">O meu perfil</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          @{auth.profile?.username} · {auth.user?.email} ·{" "}
          {auth.profile?.role ? auth.profile.role.name : "—"}
        </p>
      </div>

      <form
        onSubmit={saveName}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
        noValidate
      >
        <h2 className="font-medium text-foreground">Nome</h2>
        <Field id="name" label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
        {nameMsg ? (
          nameMsg.error ? (
            <FormError message={nameMsg.text} />
          ) : (
            <p className="text-sm text-cacto">{nameMsg.text}</p>
          )
        ) : null}
        <Button type="submit">Guardar nome</Button>
      </form>

      <form
        onSubmit={savePassword}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
        noValidate
      >
        <h2 className="font-medium text-foreground">Palavra-passe</h2>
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
        {pwdMsg ? (
          pwdMsg.error ? (
            <FormError message={pwdMsg.text} />
          ) : (
            <p className="text-sm text-cacto">{pwdMsg.text}</p>
          )
        ) : null}
        <Button type="submit">Alterar palavra-passe</Button>
      </form>

      <NotificationPreferences />
    </div>
  );
}
