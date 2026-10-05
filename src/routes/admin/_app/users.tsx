import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { FormError } from "@/components/admin/auth-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { can, canAny } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { listAssignableRoles, listProfiles, setAccess } from "@/lib/auth/users.functions";
import { statusLabels, type ProfileRow, type RoleSummary } from "@/lib/auth/types";
import { useAuth } from "@/lib/auth/use-auth";

export const Route = createFileRoute("/admin/_app/users")({
  beforeLoad: ({ context }) => requireAction(context, "users.view"),
  loader: async ({ context }) => ({
    profiles: await listProfiles(),
    roles: canAny(context.auth, ["users.approve", "users.manage"])
      ? await listAssignableRoles()
      : { ok: true as const, roles: [] as RoleSummary[] },
  }),
  component: UsersPage,
});

function UsersPage() {
  const { profiles, roles } = Route.useLoaderData();

  if (!profiles.ok) return <FormError message={profiles.message} />;

  const rows = profiles.rows;
  const assignable = roles.ok ? roles.roles : [];
  const pending = rows.filter((r) => r.status === "pending");
  const active = rows.filter((r) => r.status === "approved");
  const others = rows.filter((r) => r.status === "rejected" || r.status === "suspended");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">Utilizadores</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Aprove pedidos de acesso e escolha o perfil de cada pessoa.
        </p>
      </div>
      {roles.ok ? null : <FormError message={roles.message} />}

      <Tabs defaultValue={pending.length > 0 ? "pending" : "active"}>
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="pending">Pedidos pendentes ({pending.length})</TabsTrigger>
          <TabsTrigger value="active">Ativos ({active.length})</TabsTrigger>
          <TabsTrigger value="others">Recusados e suspensos ({others.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="pending">
          <UserList rows={pending} roles={assignable} empty="Não há pedidos por analisar." />
        </TabsContent>
        <TabsContent value="active">
          <UserList rows={active} roles={assignable} empty="Ainda não há utilizadores ativos." />
        </TabsContent>
        <TabsContent value="others">
          <UserList rows={others} roles={assignable} empty="Nenhuma conta recusada ou suspensa." />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function UserList({
  rows,
  roles,
  empty,
}: {
  rows: ProfileRow[];
  roles: RoleSummary[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;

  return (
    <ul className="mt-2 space-y-3">
      {rows.map((row) => (
        <UserCard key={row.id} row={row} roles={roles} />
      ))}
    </ul>
  );
}

function UserCard({ row, roles }: { row: ProfileRow; roles: RoleSummary[] }) {
  const router = useRouter();
  const auth = useAuth();
  const canApprove = can(auth, "users.approve");
  const canManage = can(auth, "users.manage");
  const isSelf = row.id === auth.user?.id;

  const [roleId, setRoleId] = useState(row.role?.id ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(status: "approved" | "rejected" | "suspended") {
    setError(null);
    if (status === "approved" && !roleId) return setError("Escolha o perfil antes de aprovar.");

    setBusy(true);
    const res = await setAccess({
      data: { id: row.id, status, roleId: roleId || null, note: note || undefined },
    });
    setBusy(false);

    if (!res.ok) return setError(res.message);
    setNote("");
    await router.invalidate();
  }

  const roleSelect = (
    <Select value={roleId} onValueChange={setRoleId} disabled={busy}>
      <SelectTrigger className="w-full sm:w-48" aria-label="Perfil">
        <SelectValue placeholder="Escolher perfil" />
      </SelectTrigger>
      <SelectContent>
        {roles.map((role) => (
          <SelectItem key={role.id} value={role.id}>
            {role.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <li className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">
            {row.name || "Sem nome"}
            {isSelf ? <span className="ml-2 text-xs text-muted-foreground">(você)</span> : null}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            @{row.username} · {row.email}
          </p>
          <p className="text-xs text-muted-foreground">
            Criada em {new Date(row.created_at).toLocaleDateString("pt-PT")}
          </p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline">{statusLabels[row.status]}</Badge>
          {row.role ? <Badge variant="secondary">{row.role.name}</Badge> : null}
        </div>
      </div>

      {row.decision_note ? (
        <p className="mt-2 text-sm text-muted-foreground">Nota: {row.decision_note}</p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {canApprove && !isSelf && (row.status === "pending" || row.status === "rejected") ? (
          <>
            {roleSelect}
            {row.status === "pending" ? (
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nota (opcional)"
                maxLength={300}
                className="sm:w-56"
                aria-label="Nota"
              />
            ) : null}
            <Button disabled={busy} onClick={() => run("approved")}>
              Aprovar
            </Button>
            {row.status === "pending" ? (
              <Button variant="outline" disabled={busy} onClick={() => run("rejected")}>
                Rejeitar
              </Button>
            ) : null}
          </>
        ) : null}

        {canManage && row.status === "approved" && !isSelf ? (
          <>
            {roleSelect}
            <Button
              variant="outline"
              disabled={busy || roleId === row.role?.id}
              onClick={() => run("approved")}
            >
              Guardar perfil
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => run("suspended")}>
              Suspender
            </Button>
          </>
        ) : null}

        {canManage && row.status === "suspended" ? (
          <Button disabled={busy || !row.role} onClick={() => run("approved")}>
            Reativar
          </Button>
        ) : null}
      </div>

      <div className="mt-2">
        <FormError message={error} />
      </div>
    </li>
  );
}
