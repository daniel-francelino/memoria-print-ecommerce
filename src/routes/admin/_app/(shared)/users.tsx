import { resetAuthCache } from "@/lib/shared/auth/auth-cache";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { SearchX, UserX, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PaginationBar } from "@/components/shared/admin/pagination-bar";
import { ListSkeleton, PageSkeleton } from "@/components/shared/admin/skeletons";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { can, canAny } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { statusLabels, type ProfileRow, type RoleSummary, AccountStatus } from "@/lib/shared/auth/types";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { listAssignableRoles, listProfiles, setAccess } from "@/lib/shared/auth/users.functions";
import { formatDate } from "@/lib/shared/format";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(shared)/users")({
  beforeLoad: ({ context }) => requireAction(context, "users.view"),
  loader: async ({ context }) => ({
    roles: canAny(context.auth, ["users.approve", "users.manage"])
      ? await listAssignableRoles()
      : { ok: true as const, roles: [] as RoleSummary[] },
  }),
  pendingComponent: () => <PageSkeleton />,
  component: UsersPage,
});

const PAGE_SIZE = 10;
type StatusTab = "pending" | "approved" | "other" | "all";

function UsersPage() {
  const { roles } = Route.useLoaderData();
  const [status, setStatus] = useState<StatusTab>("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);

  // The previous page stays on screen while the next one loads; an older response never
  // replaces a newer one because each combination of filters has its own query key.
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["users", status, debouncedSearch, page],
    queryFn: () =>
      listProfiles({
        data: { page, pageSize: PAGE_SIZE, status, search: debouncedSearch || undefined },
      }),
    placeholderData: keepPreviousData,
  });

  const assignable = roles.ok ? roles.roles : [];
  const counts = data?.ok ? data.counts : null;
  const label = (text: string, count: number | undefined) =>
    count === undefined ? text : `${text} (${count})`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuários"
        description="Aprove pedidos de acesso e escolha o perfil de cada pessoa."
        breadcrumbs={[{ label: "Administração" }, { label: "Usuários" }]}
      />
      {roles.ok ? null : <FormError message={roles.message} />}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          value={status}
          onValueChange={(value) => {
            setStatus(value as StatusTab);
            setPage(1);
          }}
        >
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="pending">{label("Pendentes", counts?.pending)}</TabsTrigger>
            <TabsTrigger value="approved">{label("Ativos", counts?.approved)}</TabsTrigger>
            <TabsTrigger value="other">{label("Recusados e suspensos", counts?.other)}</TabsTrigger>
            <TabsTrigger value="all">Todos</TabsTrigger>
          </TabsList>
        </Tabs>

        <Input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Pesquisar por nome, usuário ou email"
          aria-label="Pesquisar usuários"
          maxLength={80}
          className="lg:w-80"
        />
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} height="h-28" />
      ) : !data || !data.ok ? (
        <EmptyState
          icon={UserX}
          title="Não foi possível carregar os usuários"
          description={data?.ok === false ? data.message : "Verifique sua conexão e tente de novo."}
          action={<Button onClick={() => void refetch()}>Tentar novamente</Button>}
        />
      ) : data.rows.length === 0 ? (
        debouncedSearch ? (
          <EmptyState
            icon={SearchX}
            title="Nenhum resultado"
            description={`Não encontramos usuários para «${debouncedSearch}». Tente outro termo ou outro separador.`}
            action={
              <Button variant="outline" onClick={() => setSearch("")}>
                Limpar pesquisa
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title={
              status === "pending"
                ? "Não há pedidos por analisar"
                : status === "approved"
                  ? "Ainda não há usuários ativos"
                  : status === "other"
                    ? "Nenhuma conta recusada ou suspensa"
                    : "Ainda não há usuários"
            }
          />
        )
      ) : (
        <div className={isFetching ? "opacity-70 transition-opacity" : "transition-opacity"}>
          <ul className="space-y-3">
            {data.rows.map((row) => (
              <UserCard key={row.id} row={row} roles={assignable} />
            ))}
          </ul>
        </div>
      )}

      {data?.ok && data.total > 0 ? (
        <PaginationBar
          page={page}
          pageSize={PAGE_SIZE}
          total={data.total}
          onPageChange={setPage}
          disabled={isFetching}
        />
      ) : null}
    </div>
  );
}

type Decision = "approved" | "rejected" | "suspended";

function UserCard({ row, roles }: { row: ProfileRow; roles: RoleSummary[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const canApprove = can(auth, "users.approve");
  const canManage = can(auth, "users.manage");
  const isSelf = row.id === auth.user?.id;

  const [roleId, setRoleId] = useState(row.role?.id ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"rejected" | "suspended" | null>(null);

  /** Runs the decision and reports whether it succeeded. Inputs are kept when it fails. */
  async function run(status: Decision, success: string) {
    setError(null);
    if (status === AccountStatus.Approved && !roleId) {
      setError("Escolha o perfil antes de aprovar.");
      return false;
    }

    setBusy(true);
    const res = await setAccess({
      data: { id: row.id, status, roleId: roleId || null, note: note || undefined },
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.message);
      return false;
    }

    toast.success(success);
    setNote("");
    resetAuthCache();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["users"] }),
      router.invalidate(),
    ]);
    return true;
  }

  const who = row.name || row.username;
  const roleName = roles.find((role) => role.id === roleId)?.name;

  const roleSelect = (
    <Select value={roleId} onValueChange={setRoleId} disabled={busy}>
      <SelectTrigger className="w-full sm:w-48" aria-label={`Perfil de ${who}`}>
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
    <SectionCard padding="sm" as="li">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">
            {row.name || "Sem nome"}
            {isSelf ? <span className="ml-2 text-xs text-muted-foreground">(você)</span> : null}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            @{row.username} · {row.email}
          </p>
          <p className="text-xs text-muted-foreground">Criada em {formatDate(row.created_at)}</p>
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
        {canApprove &&
        !isSelf &&
        (row.status === AccountStatus.Pending || row.status === AccountStatus.Rejected) ? (
          <>
            {roleSelect}
            {row.status === AccountStatus.Pending ? (
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Nota "
                maxLength={300}
                disabled={busy}
                className="sm:w-56"
                aria-label={`Nota sobre ${who}`}
              />
            ) : null}
            <Button
              loading={busy}
              onClick={() => void run(AccountStatus.Approved, `Acesso de ${who} aprovado.`)} loadingLabel="Salvando…"
            >
              Aprovar
            </Button>
            {row.status === AccountStatus.Pending ? (
              <Button variant="outline" disabled={busy} onClick={() => setConfirm("rejected")}>
                Rejeitar
              </Button>
            ) : null}
          </>
        ) : null}

        {canManage && row.status === AccountStatus.Approved && !isSelf ? (
          <>
            {roleSelect}
            <Button
              variant="outline"
              disabled={busy || roleId === row.role?.id}
              onClick={() =>
                void run(
                  AccountStatus.Approved,
                  `Perfil de ${who} alterado para ${roleName ?? "o novo perfil"}.`,
                )
              } loading={busy} loadingLabel="Salvando…">
              Salvar perfil
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setConfirm("suspended")}>
              Suspender
            </Button>
          </>
        ) : null}

        {canManage && row.status === AccountStatus.Suspended ? (
          <Button
            disabled={busy || !row.role}
            onClick={() => void run(AccountStatus.Approved, `Acesso de ${who} reativado.`)} loading={busy} loadingLabel="Salvando…">
            Reativar
          </Button>
        ) : null}
      </div>

      <div className="mt-2">
        <FormError message={error} />
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title={confirm === "rejected" ? "Rejeitar pedido de acesso?" : "Suspender acesso?"}
        description={
          <p>
            {confirm === "rejected"
              ? `O pedido de ${who} (${row.email}) será recusado.`
              : `${who} (${row.email}) deixará de poder entrar no backoffice até ser reativado.`}
          </p>
        }
        confirmLabel={confirm === "rejected" ? "Rejeitar pedido" : "Suspender"}
        onConfirm={() =>
          run(
            confirm ?? AccountStatus.Rejected,
            confirm === "rejected" ? `Pedido de ${who} rejeitado.` : `Acesso de ${who} suspenso.`,
          )
        }
      />
    </SectionCard>
  );
}
