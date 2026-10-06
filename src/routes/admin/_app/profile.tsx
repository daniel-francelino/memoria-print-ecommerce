import { resetAuthCache } from "@/lib/auth/auth-cache";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError, PasswordField } from "@/components/admin/auth-shell";
import { PageHeader } from "@/components/admin/page-header";
import { NotificationPreferences } from "@/components/notifications/notification-preferences";
import { Button } from "@/components/ui/button";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { adminHead } from "@/lib/auth/head";
import { updateOwnName } from "@/lib/auth/profile.functions";
import { profileNameSchema, resetPasswordSchema } from "@/lib/auth/schemas";
import { focusFirstInvalid, zodFieldErrors } from "@/lib/forms";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export const Route = createFileRoute("/admin/_app/profile")({
  head: adminHead("O meu perfil"),
  component: ProfilePage,
});

type Errors = Record<string, string>;

function ProfilePage() {
  const { auth } = Route.useRouteContext();
  const router = useRouter();
  const savedName = auth.profile?.name ?? "";

  const nameForm = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(savedName);
  const [nameErrors, setNameErrors] = useState<Errors>({});
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const passwordForm = useRef<HTMLFormElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdErrors, setPwdErrors] = useState<Errors>({});
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  useUnsavedChanges(name.trim() !== savedName || password !== "" || confirmPassword !== "");

  async function saveName(event: FormEvent) {
    event.preventDefault();
    if (savingName) return;
    setNameError(null);
    setNameErrors({});

    const parsed = profileNameSchema.safeParse({ name });
    if (!parsed.success) {
      setNameErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(nameForm.current);
      return;
    }

    setSavingName(true);
    const res = await updateOwnName({ data: parsed.data });
    setSavingName(false);

    if (!res.ok) return setNameError(res.message);
    toast.success("Nome guardado.");
    resetAuthCache();
    await router.invalidate();
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (savingPwd) return;
    setPwdError(null);
    setPwdErrors({});

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setPwdErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(passwordForm.current);
      return;
    }

    setSavingPwd(true);
    const { error } = await getSupabaseBrowserClient().auth.updateUser({
      password: parsed.data.password,
    });
    setSavingPwd(false);

    if (error) return setPwdError("Não foi possível alterar a palavra-passe.");
    setPassword("");
    setConfirmPassword("");
    toast.success("Palavra-passe alterada.");
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-8">
      <PageHeader
        title="O meu perfil"
        description={`@${auth.profile?.username} · ${auth.user?.email} · ${auth.profile?.role?.name ?? "—"}`}
        breadcrumbs={[{ label: "Conta" }, { label: "O meu perfil" }]}
      />

      <form
        ref={nameForm}
        onSubmit={saveName}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
        noValidate
      >
        <h2 className="font-medium text-foreground">Nome</h2>
        <Field
          id="name"
          label="Nome"
          required
          hint="Entre 2 e 80 caracteres."
          error={nameErrors["name"]}
          value={name}
          disabled={savingName}
          onChange={(event) => setName(event.target.value)}
        />
        <FormError message={nameError} />
        <Button type="submit" disabled={savingName || name.trim() === savedName}>
          {savingName ? "A guardar…" : "Guardar nome"}
        </Button>
      </form>

      <form
        ref={passwordForm}
        onSubmit={savePassword}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
        noValidate
      >
        <h2 className="font-medium text-foreground">Palavra-passe</h2>
        <PasswordField
          id="password"
          label="Nova palavra-passe"
          required
          hint="Mínimo de 10 caracteres."
          error={pwdErrors["password"]}
          autoComplete="new-password"
          value={password}
          disabled={savingPwd}
          onChange={(event) => setPassword(event.target.value)}
        />
        <PasswordField
          id="confirmPassword"
          label="Repita a palavra-passe"
          required
          error={pwdErrors["confirmPassword"]}
          autoComplete="new-password"
          value={confirmPassword}
          disabled={savingPwd}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
        <FormError message={pwdError} />
        <Button type="submit" disabled={savingPwd}>
          {savingPwd ? "A guardar…" : "Alterar palavra-passe"}
        </Button>
      </form>

      <NotificationPreferences />
    </div>
  );
}
