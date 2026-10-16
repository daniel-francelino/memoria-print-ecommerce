import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Clock,
  Download,
  Folders,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ShareDialog, type ShareDialogState } from "@/components/shared/media/share-dialog";
import { SharedBadge } from "@/components/shared/media/shared-badge";
import {
  VirtualFolderDialog,
  type VirtualFolderDialogState,
} from "@/components/shared/media/virtual-folder-dialog";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { SHARE_TARGETS_KEY, useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { useBatchDownload } from "@/hooks/shared/media/use-batch-download";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { VIRTUAL_FOLDERS_KEY, useVirtualFolders } from "@/hooks/shared/media/use-virtual-folders";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate } from "@/lib/shared/format";
import { deleteVirtualFolder } from "@/lib/shared/media/sharing.functions";
import type { VirtualFolder } from "@/lib/shared/media/sharing-types";
import { ShareKind } from "@/lib/shared/media/sharing-types";

export const Route = createFileRoute("/admin/_app/(shared)/media/virtual/")({
  head: adminHead("Pastas virtuais"),
  beforeLoad: ({ context }) => requireAction(context, Action.Media.View),
  component: VirtualFoldersPage,
});

function VirtualFoldersPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const canUpdate = can(auth, Action.Media.Update);
  const canShare = can(auth, Action.Media.Share);
  const { folders, isLoading } = useVirtualFolders();
  const { find } = useShareTargets();
  const download = useBatchDownload();

  const [editor, setEditor] = useState<VirtualFolderDialogState>(null);
  const [sharing, setSharing] = useState<ShareDialogState>(null);
  const [removing, setRemoving] = useState<VirtualFolder | null>(null);
  const removal = useServerAction();

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: VIRTUAL_FOLDERS_KEY });
    await queryClient.invalidateQueries({ queryKey: SHARE_TARGETS_KEY });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pastas virtuais"
        description="Listas de arquivos de pastas diferentes, por exemplo o que há para imprimir. Os arquivos não saem de onde estão."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Mídia", to: "/admin/media" },
          { label: "Pastas virtuais" },
        ]}
        actions={
          <>
            {canUpdate ? (
              <Button onClick={() => setEditor({ mode: "create" })}>
                <Plus aria-hidden="true" />
                Nova pasta virtual
              </Button>
            ) : null}
          </>
        }
      />

      {isLoading ? (
        <ul
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          role="status"
          aria-label="Carregando"
        >
          {Array.from({ length: 3 }, (_, index) => (
            <li key={index}>
              <Skeleton className="h-28 w-full rounded-xl" />
            </li>
          ))}
        </ul>
      ) : folders.length === 0 ? (
        <EmptyState
          icon={Folders}
          title="Ainda não há pastas virtuais"
          description="Crie uma para juntar arquivos de várias pastas, imprimir de uma vez ou enviar a uma gráfica."
          action={
            canUpdate ? (
              <Button onClick={() => setEditor({ mode: "create" })}>
                <Plus aria-hidden="true" />
                Nova pasta virtual
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {folders.map((folder) => {
            const shared = find(ShareKind.VirtualFolder, folder.id);
            return (
              <li key={folder.id} className="relative">
                <Link
                  to="/admin/media/virtual/$folderId"
                  params={{ folderId: folder.id }}
                  className="flex h-full w-full items-start gap-4 rounded-xl border border-border bg-card p-4 pr-12 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Folders className="size-10 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 space-y-1">
                    <span className="block truncate text-base font-medium text-foreground">
                      {folder.name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {folder.assetCount === 1 ? "1 arquivo" : `${folder.assetCount} arquivos`}
                    </span>
                    {folder.note ? (
                      <span className="line-clamp-2 block text-sm text-muted-foreground">
                        {folder.note}
                      </span>
                    ) : null}
                    <span className="flex flex-wrap items-center gap-1.5 pt-1">
                      {folder.expiresAt ? (
                        <Badge variant="outline" className="gap-1">
                          <Clock className="size-3" aria-hidden="true" />
                          Até {formatDate(folder.expiresAt)}
                        </Badge>
                      ) : null}
                      {shared ? <SharedBadge expiresAt={shared.expiresAt} /> : null}
                    </span>
                  </span>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-1 top-1 size-8 pointer-coarse:size-11"
                      aria-label={`Ações da pasta virtual ${folder.name}`}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      disabled={download.busy || folder.assetCount === 0}
                      onSelect={() => void download.run({ virtualFolderId: folder.id })}
                    >
                      <Download className="size-4" aria-hidden="true" />
                      Baixar tudo (.zip)
                    </DropdownMenuItem>
                    {canShare ? (
                      <DropdownMenuItem
                        onSelect={() =>
                          setSharing({
                            mode: "create",
                            kind: ShareKind.VirtualFolder,
                            id: folder.id,
                            name: folder.name,
                          })
                        }
                      >
                        <Link2 className="size-4" aria-hidden="true" />
                        Compartilhar
                      </DropdownMenuItem>
                    ) : null}
                    {canUpdate ? (
                      <DropdownMenuItem onSelect={() => setEditor({ mode: "edit", folder })}>
                        <Pencil className="size-4" aria-hidden="true" />
                        Editar
                      </DropdownMenuItem>
                    ) : null}
                    {canUpdate ? (
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onSelect={() => setRemoving(folder)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        Excluir
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}

      <VirtualFolderDialog state={editor} onClose={() => setEditor(null)} onDone={refresh} />
      <ShareDialog state={sharing} onClose={() => setSharing(null)} onChanged={refresh} />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        destructive
        busy={removal.busy}
        title="Excluir pasta virtual?"
        description={
          <p>
            A pasta «{removing?.name}» desaparece, e os links que a partilhavam deixam de funcionar.
            Os arquivos não são apagados: continuam na biblioteca.
          </p>
        }
        confirmLabel="Excluir pasta virtual"
        onConfirm={() =>
          removing
            ? removal.run(() => deleteVirtualFolder({ data: { id: removing.id } }), {
                success: `Pasta virtual «${removing.name}» excluída.`,
                after: refresh,
              })
            : false
        }
      />
    </div>
  );
}
