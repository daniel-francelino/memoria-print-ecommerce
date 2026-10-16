import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Download, Folders, Link2, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { MediaAssetCard } from "@/components/shared/media/media-asset-card";
import { ShareDialog, type ShareDialogState } from "@/components/shared/media/share-dialog";
import { SharedBadge } from "@/components/shared/media/shared-badge";
import {
  VirtualFolderDialog,
  type VirtualFolderDialogState,
} from "@/components/shared/media/virtual-folder-dialog";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { SHARE_TARGETS_KEY, useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { useBatchDownload } from "@/hooks/shared/media/use-batch-download";
import { useIdSelection } from "@/hooks/shared/use-id-selection";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { VIRTUAL_FOLDERS_KEY } from "@/hooks/shared/media/use-virtual-folders";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate } from "@/lib/shared/format";
import {
  deleteVirtualFolder,
  getVirtualFolder,
  removeFromVirtualFolder,
} from "@/lib/shared/media/sharing.functions";
import { ShareKind } from "@/lib/shared/media/sharing-types";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(shared)/media/virtual/$folderId")({
  head: adminHead("Pasta virtual"),
  beforeLoad: ({ context }) => requireAction(context, Action.Media.View),
  component: VirtualFolderPage,
});

const FOLDER_KEY = (id: string) => [QueryKey.MediaVirtualFolder, id] as const;

function VirtualFolderPage() {
  const { folderId } = Route.useParams();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const canUpdate = can(auth, Action.Media.Update);
  const canShare = can(auth, Action.Media.Share);
  const { find } = useShareTargets();
  const download = useBatchDownload();
  const selection = useIdSelection();

  const [editor, setEditor] = useState<VirtualFolderDialogState>(null);
  const [sharing, setSharing] = useState<ShareDialogState>(null);
  const [confirm, setConfirm] = useState<"remove" | "delete" | null>(null);
  const action = useServerAction();

  const query = useQuery({
    queryKey: FOLDER_KEY(folderId),
    queryFn: () => getVirtualFolder({ data: { id: folderId } }),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: FOLDER_KEY(folderId) });
    await queryClient.invalidateQueries({ queryKey: VIRTUAL_FOLDERS_KEY });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  if (query.isLoading) return <PageSkeleton />;

  if (!query.data || !query.data.ok) {
    return (
      <EmptyState
        icon={Folders}
        title="Pasta virtual indisponível"
        description={
          query.data?.ok === false ? query.data.message : "Verifique sua conexão e tente de novo."
        }
        action={
          <Button asChild>
            <Link to="/admin/media/virtual">Voltar às pastas virtuais</Link>
          </Button>
        }
      />
    );
  }

  const { folder, items } = query.data;
  const shared = find(ShareKind.VirtualFolder, folder.id);
  const selected = selection.selected.filter((id) => items.some((item) => item.id === id));
  const allSelected = items.length > 0 && items.every((item) => selection.has(item.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title={folder.name}
        description={folder.note ?? undefined}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Mídia", to: "/admin/media" },
          { label: "Pastas virtuais", to: "/admin/media/virtual" },
          { label: folder.name },
        ]}
        actions={
          <>
            {shared ? <SharedBadge expiresAt={shared.expiresAt} /> : null}
            {folder.expiresAt ? (
              <span className="text-sm text-muted-foreground">
                Até {formatDate(folder.expiresAt)}
              </span>
            ) : null}
            {selected.length > 0 && canUpdate ? (
              <Button size="sm" variant="outline" onClick={() => setConfirm("remove")}>
                <Undo2 aria-hidden="true" />
                Remover da pasta
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={download.busy || folder.assetCount === 0}
              onClick={() => void download.run({ virtualFolderId: folder.id })}
            >
              <Download aria-hidden="true" />
              {download.progress && download.progress.total > 0
                ? `Baixando ${download.progress.done}/${download.progress.total}`
                : "Baixar tudo"}
            </Button>
            {canShare ? (
              <Button
                variant="outline"
                onClick={() =>
                  setSharing({
                    mode: "create",
                    kind: ShareKind.VirtualFolder,
                    id: folder.id,
                    name: folder.name,
                  })
                }
              >
                <Link2 aria-hidden="true" />
                Compartilhar
              </Button>
            ) : null}
            {canUpdate ? (
              <>
                <Button variant="outline" onClick={() => setEditor({ mode: "edit", folder })}>
                  <Pencil aria-hidden="true" />
                  Editar
                </Button>
                <Button asChild>
                  <Link to="/admin/media" search={{ collect: folder.id }}>
                    <Plus aria-hidden="true" />
                    Recolher arquivos
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <section
        aria-label="Arquivos da pasta virtual"
        className="space-y-4 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5"
      >
        {items.length === 0 ? (
          <EmptyState
            icon={Folders}
            title="A pasta está vazia"
            description="Use «Recolher arquivos» para escolher na biblioteca o que quer juntar aqui."
          />
        ) : (
          <>
            {canUpdate ? (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) =>
                    selection.toggleMany(
                      items.map((item) => item.id),
                      checked === true,
                    )
                  }
                  aria-label="Selecionar todos os arquivos da pasta"
                />
                Selecionar todos
              </label>
            ) : null}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {items.map((item) => (
                <li key={item.id}>
                  <MediaAssetCard
                    item={item}
                    selectable={canUpdate}
                    selected={selection.has(item.id)}
                    onSelectedChange={(checked) => selection.toggle(item.id, checked)}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {canUpdate ? (
        <div className="flex justify-end">
          <Button variant="ghost" className="text-destructive" onClick={() => setConfirm("delete")}>
            <Trash2 aria-hidden="true" />
            Excluir pasta virtual
          </Button>
        </div>
      ) : null}

      <VirtualFolderDialog state={editor} onClose={() => setEditor(null)} onDone={refresh} />
      <ShareDialog state={sharing} onClose={() => setSharing(null)} onChanged={refresh} />

      <ConfirmDialog
        open={confirm === "remove"}
        onOpenChange={(open) => !open && setConfirm(null)}
        busy={action.busy}
        title="Remover da pasta virtual?"
        description={
          <p>
            Os arquivos escolhidos deixam de estar listados nesta pasta. Não são apagados nem
            movidos: continuam na biblioteca.
          </p>
        }
        confirmLabel="Remover"
        onConfirm={() =>
          action.run(
            () => removeFromVirtualFolder({ data: { id: folder.id, assetIds: selected } }),
            {
              success: (result) =>
                result.removed === 1
                  ? "1 arquivo removido."
                  : `${result.removed} arquivos removidos.`,
              after: async () => {
                selection.clear();
                await refresh();
              },
            },
          )
        }
      />

      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={action.busy}
        title="Excluir pasta virtual?"
        description={
          <p>
            A pasta «{folder.name}» desaparece, e os links que a partilhavam deixam de funcionar. Os
            arquivos não são apagados.
          </p>
        }
        confirmLabel="Excluir pasta virtual"
        onConfirm={() =>
          action.run(() => deleteVirtualFolder({ data: { id: folder.id } }), {
            success: "Pasta virtual excluída.",
            after: async () => {
              await refresh();
              await navigate({ to: "/admin/media/virtual" });
            },
          })
        }
      />
    </div>
  );
}
