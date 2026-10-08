import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Download, Folders, Link2, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { MediaAssetCard } from "@/components/media/media-asset-card";
import { ShareDialog, type ShareDialogState } from "@/components/media/share-dialog";
import { SharedBadge } from "@/components/media/shared-badge";
import {
  VirtualFolderDialog,
  type VirtualFolderDialogState,
} from "@/components/media/virtual-folder-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SHARE_TARGETS_KEY, useShareTargets } from "@/hooks/use-share-targets";
import { useBatchDownload } from "@/hooks/use-batch-download";
import { useIdSelection } from "@/hooks/use-id-selection";
import { useServerAction } from "@/hooks/use-server-action";
import { VIRTUAL_FOLDERS_KEY } from "@/hooks/use-virtual-folders";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate } from "@/lib/format";
import {
  deleteVirtualFolder,
  getVirtualFolder,
  removeFromVirtualFolder,
} from "@/lib/media/sharing.functions";
import { ShareKind } from "@/lib/media/sharing-types";

export const Route = createFileRoute("/admin/_app/media/virtual/$folderId")({
  head: adminHead("Pasta virtual"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  component: VirtualFolderPage,
});

const FOLDER_KEY = (id: string) => ["media-virtual-folder", id] as const;

function VirtualFolderPage() {
  const { folderId } = Route.useParams();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const canUpdate = can(auth, "media.update");
  const canShare = can(auth, "media.share");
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
          query.data?.ok === false ? query.data.message : "Verifique a ligação e tente de novo."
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
          { label: "Multimédia", to: "/admin/media" },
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
                Retirar da pasta
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={download.busy || folder.assetCount === 0}
              onClick={() => void download.run({ virtualFolderId: folder.id })}
            >
              <Download aria-hidden="true" />
              {download.progress && download.progress.total > 0
                ? `A descarregar ${download.progress.done}/${download.progress.total}`
                : "Descarregar tudo"}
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
                Partilhar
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
                    Recolher ficheiros
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <section
        aria-label="Ficheiros da pasta virtual"
        className="space-y-4 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5"
      >
        {items.length === 0 ? (
          <EmptyState
            icon={Folders}
            title="A pasta está vazia"
            description="Use «Recolher ficheiros» para escolher na biblioteca o que quer juntar aqui."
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
                  aria-label="Selecionar todos os ficheiros da pasta"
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
            Eliminar pasta virtual
          </Button>
        </div>
      ) : null}

      <VirtualFolderDialog state={editor} onClose={() => setEditor(null)} onDone={refresh} />
      <ShareDialog state={sharing} onClose={() => setSharing(null)} onChanged={refresh} />

      <ConfirmDialog
        open={confirm === "remove"}
        onOpenChange={(open) => !open && setConfirm(null)}
        busy={action.busy}
        title="Retirar da pasta virtual?"
        description={
          <p>
            Os ficheiros escolhidos deixam de estar listados nesta pasta. Não são apagados nem
            movidos: continuam na biblioteca.
          </p>
        }
        confirmLabel="Retirar"
        onConfirm={() =>
          action.run(
            () => removeFromVirtualFolder({ data: { id: folder.id, assetIds: selected } }),
            {
              success: (result) =>
                result.removed === 1
                  ? "1 ficheiro retirado."
                  : `${result.removed} ficheiros retirados.`,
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
        title="Eliminar pasta virtual?"
        description={
          <p>
            A pasta «{folder.name}» desaparece, e as ligações que a partilhavam deixam de funcionar.
            Os ficheiros não são apagados.
          </p>
        }
        confirmLabel="Eliminar pasta virtual"
        onConfirm={() =>
          action.run(() => deleteVirtualFolder({ data: { id: folder.id } }), {
            success: "Pasta virtual eliminada.",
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
