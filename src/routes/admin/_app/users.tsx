import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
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
import { listProfiles, setAccess } from "@/lib/auth/users.functions";
import { roleLabels, statusLabels, type AppRole, type ProfileRow } from "@/lib/auth/types";

export const Route = createFileRoute("/admin/_app/users")({
  beforeLoad: ({ context }) => {
    if (context.auth.profile?.role !== "admin") throw redirect({ to: "/admin" });
  },
  loader: () => listProfiles(),
  component: UsersPage,
});

function UsersPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();

  if (!result.ok) return <FormError message={result.message} />;

  const rows = result.rows;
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

      <Tabs defaultValue={pending.length > 0 ? "pending" : "active"}>
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="pending">Pedidos pendentes ({pending.length})</TabsTrigger>
          <TabsTrigger value="active">Ativos ({active.length})</TabsTrigger>
          <TabsTrigger value="others">Recusados e suspensos ({others.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="pending">
          <UserList rows={pending} selfId={auth.user?.id} empty="Não há pedidos por analisar." />
        </TabsContent>
        <TabsContent value="active">
          <UserList
            rows={active}
            selfId={auth.user?.id}
            empty="Ainda não há utilizadores ativos."
          />
        </TabsContent>
        <TabsContent value="others">
          <UserList
            rows={others}
            selfId={auth.user?.id}
            empty="Nenhuma conta recusada ou suspensa."
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function UserList({
  rows,
  selfId,
  empty,
}: {
  rows: ProfileRow[];
  selfId: string | undefined;
  empty: string;
}) {
  if (rows.length === 0) return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;

  return (
    <ul className="mt-2 space-y-3">
      {rows.map((row) => (
        <UserCard key={row.id} row={row} isSelf={row.id === selfId} />
      ))}
    </ul>
  );
}

function UserCard({ row, isSelf }: { row: ProfileRow; isSelf: boolean }) {
  const router = useRouter();
  const [role, setRole] = useState<AppRole | "">(row.role ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(status: "approved" | "rejected" | "suspended") {
    setError(null);
    if (status === "approved" && !role) return setError("Escolha o perfil antes de aprovar.");

    setBusy(true);
    const res = await setAccess({
      data: { id: row.id, status, role: role || null, note: note || undefined },
    });
    setBusy(false);

    if (!res.ok) return setError(res.message);
    setNote("");
    await router.invalidate();
  }

  const roleSelect = (
    <Select value={role} onValueChange={(v) => setRole(v as AppRole)} disabled={busy}>
      <SelectTrigger className="w-full sm:w-48" aria-label="Perfil">
        <SelectValue placeholder="Escolher perfil" />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(roleLabels) as AppRole[]).map((r) => (
          <SelectItem key={r} value={r}>
            {roleLabels[r]}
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
          <p className="truncate text-sm text-muted-foreground">{row.email}</p>
          <p className="text-xs text-muted-foreground">
            Criada em {new Date(row.created_at).toLocaleDateString("pt-PT")}
          </p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline">{statusLabels[row.status]}</Badge>
          {row.role ? <Badge variant="secondary">{roleLabels[row.role]}</Badge> : null}
        </div>
      </div>

      {row.decision_note ? (
        <p className="mt-2 text-sm text-muted-foreground">Nota: {row.decision_note}</p>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {row.status === "pending" || row.status === "rejected" ? (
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

        {row.status === "approved" && !isSelf ? (
          <>
            {roleSelect}
            <Button
              variant="outline"
              disabled={busy || role === row.role}
              onClick={() => run("approved")}
            >
              Guardar perfil
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => run("suspended")}>
              Suspender
            </Button>
          </>
        ) : null}

        {row.status === "suspended" ? (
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
