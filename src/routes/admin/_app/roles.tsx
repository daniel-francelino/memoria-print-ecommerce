import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { moduleLabels } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { grant, groupByModule, revoke } from "@/lib/auth/role-matrix";
import { deleteRole, listRoles, saveRole } from "@/lib/auth/roles.functions";
import { firstIssue, saveRoleSchema } from "@/lib/auth/schemas";
import type { ActionInfo, RoleDetail } from "@/lib/auth/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/_app/roles")({
  beforeLoad: ({ context }) => requireAction(context, "roles.manage"),
  loader: () => listRoles(),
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

function RolesPage() {
  const result = Route.useLoaderData();
  const [draft, setDraft] = useState<Draft | null>(null);

  if (!result.ok) return <FormError message={result.message} />;

  const { roles, catalog } = result;
  const editable = catalog.filter((action) => !action.adminOnly);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">Perfis</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Um perfil é um conjunto de ações. Escolha o que cada perfil pode fazer.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
        <aside className="space-y-2">
          <Button className="w-full" onClick={() => setDraft({ ...emptyDraft })}>
            Novo perfil
          </Button>
          <ul className="space-y-1">
            {roles.map((role) => (
              <li key={role.id}>
                <button
                  type="button"
                  onClick={() => setDraft(toDraft(role))}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors",
                    draft?.id === role.id
                      ? "border-primary bg-accent text-foreground"
                      : "border-border bg-card text-foreground hover:bg-accent",
                  )}
                >
                  <span className="truncate">{role.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {role.isSystem ? "Sistema" : `${role.userCount}`}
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
              onSelect={setDraft}
            />
          ) : (
            <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
              Escolha um perfil à esquerda, ou crie um novo.
            </p>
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
}: {
  initial: Draft;
  catalog: ActionInfo[];
  onSelect: (draft: Draft | null) => void;
}) {
  const router = useRouter();
  const readOnly = initial.isSystem;

  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [selected, setSelected] = useState(() => new Set(initial.actions));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const groups = useMemo(() => groupByModule(catalog), [catalog]);
  const withoutAccess = groups
    .filter(([, actions]) => actions.every((action) => !selected.has(action.key)))
    .map(([module]) => moduleLabels[module] ?? module);

  function toggle(key: string, on: boolean) {
    setSaved(false);
    setSelected((current) =>
      on ? grant(current, [key], catalog) : revoke(current, [key], catalog),
    );
  }

  function toggleModule(actions: ActionInfo[], on: boolean) {
    setSaved(false);
    const keys = actions.map((action) => action.key);
    setSelected((current) => (on ? grant(current, keys, catalog) : revoke(current, keys, catalog)));
  }

  async function onSave() {
    setError(null);
    setSaved(false);

    const payload = { id: initial.id, name, description, actions: [...selected] };
    const parsed = saveRoleSchema.safeParse(payload);
    if (!parsed.success) return setError(firstIssue(parsed.error));

    setBusy(true);
    const res = await saveRole({ data: parsed.data });
    setBusy(false);

    if (!res.ok) return setError(res.message);
    setSaved(true);
    await router.invalidate();
    if (!initial.id)
      onSelect({ ...initial, id: res.id, name, description, actions: [...selected] });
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
    if (!initial.id) return;
    if (!confirmDelete) return setConfirmDelete(true);

    setError(null);
    setBusy(true);
    const res = await deleteRole({ data: { id: initial.id } });
    setBusy(false);

    if (!res.ok) return setError(res.message);
    onSelect(null);
    await router.invalidate();
  }

  return (
    <div className="space-y-5 rounded-2xl border border-border bg-card p-5">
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
        <div className="space-y-1.5">
          <Label htmlFor="role-name">Nome</Label>
          <Input
            id="role-name"
            value={name}
            disabled={readOnly || busy}
            maxLength={60}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="role-description">Descrição</Label>
          <Textarea
            id="role-description"
            value={description}
            disabled={readOnly || busy}
            maxLength={200}
            rows={2}
            onChange={(e) => {
              setDescription(e.target.value);
              setSaved(false);
            }}
          />
        </div>
      </div>

      {readOnly ? null : (
        <>
          <div className="space-y-4">
            {groups.map(([module, actions]) => (
              <fieldset key={module} className="rounded-md border border-border p-3">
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
      {saved ? <p className="text-sm text-cacto">Perfil guardado.</p> : null}

      <div className="flex flex-wrap gap-2">
        {readOnly ? null : (
          <Button onClick={onSave} disabled={busy}>
            {initial.id ? "Guardar alterações" : "Criar perfil"}
          </Button>
        )}
        {initial.id ? (
          <Button variant="outline" onClick={onDuplicate} disabled={busy}>
            Duplicar
          </Button>
        ) : null}
        {initial.id && !readOnly ? (
          <Button
            variant="outline"
            onClick={onDelete}
            disabled={busy || initial.userCount > 0}
            title={initial.userCount > 0 ? "Há utilizadores com este perfil." : undefined}
          >
            {confirmDelete ? "Confirmar: apagar perfil" : "Apagar"}
          </Button>
        ) : null}
      </div>
      {initial.userCount > 0 && !readOnly ? (
        <p className="text-xs text-muted-foreground">
          {initial.userCount === 1 ? "1 utilizador tem" : `${initial.userCount} utilizadores têm`}{" "}
          este perfil; mude-lhes o perfil antes de o apagar.
        </p>
      ) : null}
    </div>
  );
}
