import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Ban, Copy, ExternalLink, Link2, Lock, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/admin/data-table";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ShareDialog, type ShareDialogState } from "@/components/shared/media/share-dialog";
import { ShareStatusBadge } from "@/components/shared/media/share-status-badge";
import { SHARE_TARGETS_KEY } from "@/hooks/shared/media/use-share-targets";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import { listShares, revokeShare } from "@/lib/shared/media/sharing.functions";
import {
  shareKindLabels,
  shareStateOf,
  shareUrlOf,
  type ShareSummary,
  ShareStatus,
  ShareState,
} from "@/lib/shared/media/sharing-types";
import { ALL } from "@/lib/shared/enums";
import { QueryKey } from "@/lib/shared/query-keys";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(shared)/media/shares")({
  head: adminHead("Links compartilhados"),
  beforeLoad: ({ context }) => requireAction(context, Action.Media.Share),
  component: SharesPage,
});

type Tab = "active" | "ended" | "all";

const SHARES_KEY = [QueryKey.MediaShares] as const;

const columns: DataTableColumn<ShareSummary>[] = [
  {
    id: "label",
    label: "Link",
    cell: (share) => (
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate font-medium text-foreground">
          {share.hasPassword ? (
            <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Com senha" />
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
      const active = shareStateOf(share) === ShareState.Active;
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
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Links compartilhados"
        description="O que compartilhou por link com clientes ou gráficas: quando termina, quantas vezes foi aberto e baixado."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Mídia", to: "/admin/media" },
          { label: "Links compartilhados" },
        ]}
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativas" },
          { value: "ended", label: "Terminadas" },
          { value: ALL, label: "Todas" },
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
              ? "Verifique sua conexão e tente de novo."
              : query.data.ok
                ? null
                : query.data.message
        }
        onRetry={() => void query.refetch()}
        caption="Links de compartilhamento"
        columns={columns}
        rowKey={(share) => share.id}
        rowLabel={(share) => share.label}
        actions={(share) => {
          const active = shareStateOf(share) === ShareState.Active;
          const endedReason = active ? undefined : "Este link não está mais ativa.";
          return [
            { id: "copy", label: "Copiar link", icon: Copy, onSelect: (row) => void copy(row) },
            {
              id: "open",
              label: "Abrir link",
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
                share.status === ShareStatus.Active
                  ? undefined
                  : "Só se edita um link que não foi revogada.",
            },
            {
              id: "revoke",
              label: "Revogar",
              icon: Ban,
              destructive: true,
              onSelect: setRevoking,
              disabledReason: share.status === ShareStatus.Active ? undefined : endedReason,
            },
          ];
        }}
        empty={
          <EmptyState
            icon={Link2}
            title={search ? "Nenhum resultado" : "Sem links aqui"}
            description={
              search
                ? "Tente outro termo ou outro separador."
                : "Compartilhe um arquivo, uma pasta ou uma pasta virtual a partir da Mídia."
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
        title="Revogar link?"
        description={
          <p>
            O link «{revoking?.label}» deixa de funcionar de imediato. Quem já descarregou arquivos
            fica com as cópias.
          </p>
        }
        confirmLabel="Revogar link"
        onConfirm={() =>
          revoking
            ? revocation.run(() => revokeShare({ data: { id: revoking.id } }), {
                success: "Link revogado.",
                after: refresh,
              })
            : false
        }
      />
    </div>
  );
}
