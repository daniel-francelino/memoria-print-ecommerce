import { resetAuthCache } from "@/lib/shared/auth/auth-cache";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormError, PasswordField } from "@/components/shared/admin/auth-shell";
import { PageHeader } from "@/components/shared/admin/page-header";
import { NotificationPreferences } from "@/components/shared/notifications/notification-preferences";
import { Button } from "@/components/shared/ui/button";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { adminHead } from "@/lib/shared/auth/head";
import { updateOwnName } from "@/lib/shared/auth/profile.functions";
import { profileNameSchema, resetPasswordSchema } from "@/lib/shared/auth/schemas";
import { focusFirstInvalid, zodFieldErrors } from "@/lib/shared/forms";
import { getSupabaseBrowserClient } from "@/lib/shared/supabase/client";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(shared)/profile")({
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
    toast.success("Nome salvo.");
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

    if (error) return setPwdError("Não foi possível alterar a senha.");
    setPassword("");
    setConfirmPassword("");
    toast.success("Senha alterada.");
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-8">
      <PageHeader
        title="O meu perfil"
        description={`@${auth.profile?.username} · ${auth.user?.email} · ${auth.profile?.role?.name ?? "—"}`}
        breadcrumbs={[{ label: "Conta" }, { label: "O meu perfil" }]}
      />

      <SectionCard
        as="form"
        className="space-y-4"
        ref={nameForm}
        onSubmit={saveName}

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
        <Button
          type="submit"
          disabled={savingName || name.trim() === savedName}
          loading={savingName}
        >
          Salvar nome
        </Button>
      </SectionCard>

      <SectionCard
        as="form"
        className="space-y-4"
        ref={passwordForm}
        onSubmit={savePassword}

        noValidate
      >
        <h2 className="font-medium text-foreground">Senha</h2>
        <PasswordField
          id="password"
          label="Nova senha"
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
          label="Repita a senha"
          required
          error={pwdErrors["confirmPassword"]}
          autoComplete="new-password"
          value={confirmPassword}
          disabled={savingPwd}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
        <FormError message={pwdError} />
        <Button type="submit" loading={savingPwd}>
          Alterar senha
        </Button>
      </SectionCard>

      <NotificationPreferences />
    </div>
  );
}
