import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Ban, Copy, ExternalLink, Link2, Lock, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { ShareDialog, type ShareDialogState } from "@/components/media/share-dialog";
import { ShareStatusBadge } from "@/components/media/share-status-badge";
import { Button } from "@/components/ui/button";
import { SHARE_TARGETS_KEY } from "@/hooks/use-share-targets";
import { useServerAction } from "@/hooks/use-server-action";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime } from "@/lib/format";
import { listShares, revokeShare } from "@/lib/media/sharing.functions";
import {
  shareKindLabels,
  shareStateOf,
  shareUrlOf,
  type ShareSummary,
} from "@/lib/media/sharing-types";

export const Route = createFileRoute("/admin/_app/media/shares")({
  head: adminHead("Ligações partilhadas"),
  beforeLoad: ({ context }) => requireAction(context, "media.share"),
  component: SharesPage,
});

type Tab = "active" | "ended" | "all";

const SHARES_KEY = ["media-shares"] as const;

const columns: DataTableColumn<ShareSummary>[] = [
  {
    id: "label",
    label: "Ligação",
    cell: (share) => (
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate font-medium text-foreground">
          {share.hasPassword ? (
            <Lock
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-label="Com palavra-passe"
            />
          ) : null}
          {share.label}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {share.kind ? `${shareKindLabels[share.kind]}: ` : ""}
          {share.targetName ?? "Conteúdo removido"}
        </p>
      </div>
    ),
  },
  {
    id: "state",
    label: "Estado",
    cell: (share) => <ShareStatusBadge state={shareStateOf(share)} />,
  },
  {
    id: "expires",
    label: "Válida até",
    cell: (share) =>
      share.expiresAt ? (
        formatDateTime(share.expiresAt)
      ) : (
        <span className="text-muted-foreground">Sem data de fim</span>
      ),
  },
  {
    id: "downloads",
    label: "Descargas",
    cell: (share) =>
      share.maxDownloads === null
        ? String(share.downloadCount)
        : `${share.downloadCount} de ${share.maxDownloads}`,
  },
  { id: "views", label: "Visitas", cell: (share) => String(share.views) },
  {
    id: "last",
    label: "Último acesso",
    cell: (share) =>
      share.lastAccessedAt ? (
        formatDateTime(share.lastAccessedAt)
      ) : (
        <span className="text-muted-foreground">Ainda não abriram</span>
      ),
  },
];

function SharesPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("active");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<ShareDialogState>(null);
  const [revoking, setRevoking] = useState<ShareSummary | null>(null);
  const revocation = useServerAction();

  const query = useQuery({ queryKey: SHARES_KEY, queryFn: () => listShares() });
  const all = useMemo(() => (query.data?.ok ? query.data.shares : []), [query.data]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return all.filter((share) => {
      const active = shareStateOf(share) === "active";
      if (tab === "active" && !active) return false;
      if (tab === "ended" && active) return false;
      return term === "" || `${share.label} ${share.targetName ?? ""}`.toLowerCase().includes(term);
    });
  }, [all, tab, search]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: SHARES_KEY });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  async function copy(share: ShareSummary) {
    try {
      await navigator.clipboard.writeText(shareUrlOf(window.location.origin, share.token));
      toast.success("Ligação copiada.");
    } catch {
      toast.error("Não foi possível copiar a ligação.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ligações partilhadas"
        description="O que partilhou por ligação com clientes ou gráficas: quando termina, quantas vezes foi aberto e descarregado."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Multimédia", to: "/admin/media" },
          { label: "Ligações partilhadas" },
        ]}
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/media">Voltar à multimédia</Link>
          </Button>
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativas" },
          { value: "ended", label: "Terminadas" },
          { value: "all", label: "Todas" },
        ]}
        status={tab}
        onStatusChange={setTab}
        search={search}
        onSearchChange={setSearch}
        placeholder="Pesquisar por etiqueta ou nome"
      />

      <DataTable
        rows={rows}
        loading={query.isLoading}
        refreshing={query.isFetching}
        error={
          query.isLoading
            ? null
            : !query.data
              ? "Verifique a ligação e tente de novo."
              : query.data.ok
                ? null
                : query.data.message
        }
        onRetry={() => void query.refetch()}
        caption="Ligações de partilha"
        columns={columns}
        rowKey={(share) => share.id}
        rowLabel={(share) => share.label}
        actions={(share) => {
          const active = shareStateOf(share) === "active";
          const endedReason = active ? undefined : "Esta ligação já não está ativa.";
          return [
            { id: "copy", label: "Copiar ligação", icon: Copy, onSelect: (row) => void copy(row) },
            {
              id: "open",
              label: "Abrir ligação",
              icon: ExternalLink,
              onSelect: (row) =>
                window.open(shareUrlOf(window.location.origin, row.token), "_blank", "noopener"),
            },
            {
              id: "edit",
              label: "Editar",
              icon: Pencil,
              onSelect: (row) => setDialog({ mode: "edit", share: row }),
              disabledReason:
                share.status === "active"
                  ? undefined
                  : "Só se edita uma ligação que não foi revogada.",
            },
            {
              id: "revoke",
              label: "Revogar",
              icon: Ban,
              destructive: true,
              onSelect: setRevoking,
              disabledReason: share.status === "active" ? undefined : endedReason,
            },
          ];
        }}
        empty={
          <EmptyState
            icon={Link2}
            title={search ? "Nenhum resultado" : "Sem ligações aqui"}
            description={
              search
                ? "Tente outro termo ou outro separador."
                : "Partilhe um ficheiro, uma pasta ou uma pasta virtual a partir da multimédia."
            }
          />
        }
      />

      <ShareDialog state={dialog} onClose={() => setDialog(null)} onChanged={refresh} />

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => {
          if (!open) setRevoking(null);
        }}
        destructive
        busy={revocation.busy}
        title="Revogar ligação?"
        description={
          <p>
            A ligação «{revoking?.label}» deixa de funcionar de imediato. Quem já descarregou
            ficheiros fica com as cópias.
          </p>
        }
        confirmLabel="Revogar ligação"
        onConfirm={() =>
          revoking
            ? revocation.run(() => revokeShare({ data: { id: revoking.id } }), {
                success: "Ligação revogada.",
                after: refresh,
              })
            : false
        }
      />
    </div>
  );
}
