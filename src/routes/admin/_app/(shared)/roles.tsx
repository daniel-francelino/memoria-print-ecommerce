import { resetAuthCache } from "@/lib/shared/auth/auth-cache";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { Textarea } from "@/components/shared/ui/textarea";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { moduleLabels } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { grant, groupByModule, revoke } from "@/lib/shared/auth/role-matrix";
import { deleteRole, listRoles, saveRole } from "@/lib/shared/auth/roles.functions";
import { saveRoleSchema } from "@/lib/shared/auth/schemas";
import type { ActionInfo, RoleDetail } from "@/lib/shared/auth/types";
import { focusFirstInvalid, zodFieldErrors } from "@/lib/shared/forms";
import { cn } from "@/lib/shared/utils";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(shared)/roles")({
  beforeLoad: ({ context }) => requireAction(context, "roles.manage"),
  loader: () => listRoles(),
  pendingComponent: () => <PageSkeleton />,
  component: RolesPage,
});

type Draft = {
  /** `null` while creating a new role. */
  id: string | null;
  name: string;
  description: string;
  actions: string[];
  isSystem: boolean;
  userCount: number;
};

const emptyDraft: Draft = {
  id: null,
  name: "",
  description: "",
  actions: [],
  isSystem: false,
  userCount: 0,
};

const toDraft = (role: RoleDetail): Draft => ({
  id: role.id,
  name: role.name,
  description: role.description ?? "",
  actions: role.actions,
  isSystem: role.isSystem,
  userCount: role.userCount,
});

const sameActions = (a: Iterable<string>, b: Iterable<string>) => {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((key) => right.has(key));
};

function RolesPage() {
  const result = Route.useLoaderData();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const confirmDiscard = useUnsavedChanges(dirty);

  /** Switches the record being edited, asking first if there are unsaved changes. */
  const select = async (next: Draft | null, force = false) => {
    if (!force && !(await confirmDiscard())) return;
    setDirty(false);
    setDraft(next);
  };

  if (!result.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Perfis"
          breadcrumbs={[{ label: "Administração" }, { label: "Perfis" }]}
        />
        <FormError message={result.message} />
      </div>
    );
  }

  const { roles, catalog } = result;
  const editable = catalog.filter((action) => !action.adminOnly);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perfis"
        description="Um perfil é um conjunto de ações. Escolha o que cada perfil pode fazer."
        breadcrumbs={[{ label: "Administração" }, { label: "Perfis" }]}
        actions={<Button onClick={() => void select({ ...emptyDraft })}>Novo perfil</Button>}
      />

      <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
        <aside aria-label="Lista de perfis">
          <ul className="space-y-1">
            {roles.map((role) => (
              <li key={role.id}>
                <button
                  type="button"
                  onClick={() => void select(toDraft(role))}
                  aria-current={draft?.id === role.id ? "true" : undefined}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors",
                    draft?.id === role.id
                      ? "border-primary bg-accent text-foreground"
                      : "border-border bg-card text-foreground hover:bg-accent",
                  )}
                >
                  <span className="truncate">{role.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {role.isSystem ? "Sistema" : `${role.userCount} util.`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section>
          {draft ? (
            <RoleEditor
              key={draft.id ?? "new"}
              initial={draft}
              catalog={editable}
              onSelect={select}
              onDirtyChange={setDirty}
            />
          ) : (
            <EmptyState
              icon={KeyRound}
              title="Escolha um perfil"
              description="Selecione um perfil na lista para ver ou alterar as suas ações, ou crie um novo."
            />
          )}
        </section>
      </div>
    </div>
  );
}

function RoleEditor({
  initial,
  catalog,
  onSelect,
  onDirtyChange,
}: {
  initial: Draft;
  catalog: ActionInfo[];
  onSelect: (draft: Draft | null, force?: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const readOnly = initial.isSystem;

  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [selected, setSelected] = useState(() => new Set(initial.actions));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const dirty =
    !readOnly &&
    (name !== initial.name ||
      description !== initial.description ||
      !sameActions(selected, initial.actions));

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const groups = useMemo(() => groupByModule(catalog), [catalog]);
  const withoutAccess = groups
    .filter(([, actions]) => actions.every((action) => !selected.has(action.key)))
    .map(([module]) => moduleLabels[module] ?? module);

  function toggle(key: string, on: boolean) {
    setSelected((current) =>
      on ? grant(current, [key], catalog) : revoke(current, [key], catalog),
    );
  }

  function toggleModule(actions: ActionInfo[], on: boolean) {
    const keys = actions.map((action) => action.key);
    setSelected((current) => (on ? grant(current, keys, catalog) : revoke(current, keys, catalog)));
  }

  async function onSave() {
    setError(null);
    setFieldErrors({});

    const parsed = saveRoleSchema.safeParse({
      id: initial.id,
      name,
      description,
      actions: [...selected],
    });
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      focusFirstInvalid(formRef.current);
      return;
    }

    setBusy(true);
    const res = await saveRole({ data: parsed.data });
    setBusy(false);

    // On failure everything the user typed stays as it is.
    if (!res.ok) return setError(res.message);

    toast.success(initial.id ? "Perfil salvo." : `Perfil «${parsed.data.name}» criado.`);
    onSelect(
      { ...initial, id: res.id, name: parsed.data.name, description, actions: [...selected] },
      true,
    );
    resetAuthCache();
    await router.invalidate();
  }

  function onDuplicate() {
    onSelect({
      id: null,
      name: `${name} (cópia)`,
      description,
      actions: [...selected],
      isSystem: false,
      userCount: 0,
    });
  }

  async function onDelete() {
    if (!initial.id) return false;

    setError(null);
    setBusy(true);
    const res = await deleteRole({ data: { id: initial.id } });
    setBusy(false);

    if (!res.ok) {
      setError(res.message);
      return false;
    }

    toast.success(`Perfil «${initial.name}» apagado.`);
    onSelect(null, true);
    resetAuthCache();
    await router.invalidate();
    return true;
  }

  return (
    <SectionCard as="form" className="space-y-5"
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void onSave();
      }}
     
    >
      {readOnly ? (
        <div className="rounded-md border border-border bg-background p-3 text-sm">
          <Badge variant="secondary" className="mr-2">
            Acesso total
          </Badge>
          Este perfil tem todas as ações, incluindo as que vierem a ser criadas. Não pode ser
          alterado nem apagado.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="role-name"
          label="Nome"
          required
          hint="Entre 2 e 60 caracteres."
          error={fieldErrors["name"]}
          value={name}
          disabled={readOnly || busy}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="role-description">Descrição</Label>
          <Textarea
            id="role-description"
            value={description}
            disabled={readOnly || busy}
            maxLength={200}
            rows={2}
            aria-invalid={fieldErrors["description"] ? true : undefined}
            onChange={(event) => setDescription(event.target.value)}
          />
          {fieldErrors["description"] ? (
            <p className="text-xs text-destructive">{fieldErrors["description"]}</p>
          ) : (
            <p className="text-xs text-muted-foreground">Opcional, até 200 caracteres.</p>
          )}
        </div>
      </div>

      {readOnly ? null : (
        <>
          <div className="space-y-4">
            {groups.map(([module, actions]) => (
              <fieldset key={module} className="rounded-md border border-border px-3 pb-3 pt-1">
                <legend className="px-1 text-sm font-medium text-foreground">
                  {moduleLabels[module] ?? module}
                </legend>
                <div className="mb-2 flex gap-3 text-xs">
                  <button
                    type="button"
                    className="text-primary underline-offset-4 hover:underline"
                    onClick={() => toggleModule(actions, true)}
                    disabled={busy}
                  >
                    Selecionar tudo
                  </button>
                  <button
                    type="button"
                    className="text-muted-foreground underline-offset-4 hover:underline"
                    onClick={() => toggleModule(actions, false)}
                    disabled={busy}
                  >
                    Limpar
                  </button>
                </div>
                <ul className="space-y-2">
                  {actions.map((action) => (
                    <li key={action.key} className="flex items-start gap-2">
                      <Checkbox
                        id={`action-${action.key}`}
                        checked={selected.has(action.key)}
                        disabled={busy}
                        onCheckedChange={(checked) => toggle(action.key, checked === true)}
                        className="mt-0.5"
                      />
                      <Label
                        htmlFor={`action-${action.key}`}
                        className="text-sm font-normal leading-snug"
                      >
                        {action.description}
                      </Label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>

          {withoutAccess.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Sem qualquer acesso a: {withoutAccess.join(", ")}.
            </p>
          ) : null}
        </>
      )}

      <FormError message={error} />

      <div className="flex flex-wrap items-center gap-2">
        {readOnly ? null : (
          <Button type="submit" disabled={busy || (!!initial.id && !dirty)}>
            {busy ? "Salvando…" : initial.id ? "Salvar alterações" : "Criar perfil"}
          </Button>
        )}
        {initial.id ? (
          <Button type="button" variant="outline" onClick={onDuplicate} disabled={busy}>
            Duplicar
          </Button>
        ) : null}
        {initial.id && !readOnly ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmDelete(true)}
            disabled={busy || initial.userCount > 0}
          >
            Apagar
          </Button>
        ) : null}
        {dirty ? (
          <span className="text-xs text-muted-foreground">Alterações por salvar</span>
        ) : null}
      </div>
      {initial.userCount > 0 && !readOnly ? (
        <p className="text-xs text-muted-foreground">
          {initial.userCount === 1 ? "1 usuário tem" : `${initial.userCount} usuários têm`} este
          perfil; mude-lhes o perfil antes de o apagar.
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        destructive
        busy={busy}
        title="Apagar perfil?"
        description={
          <p>
            O perfil «{initial.name}» será apagado de forma definitiva. Esta ação não pode ser
            desfeita.
          </p>
        }
        confirmLabel="Apagar perfil"
        onConfirm={onDelete}
      />
    </SectionCard>
  );
}
