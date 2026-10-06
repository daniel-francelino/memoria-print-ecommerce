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

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { ShareDialog, type ShareDialogState } from "@/components/media/share-dialog";
import { SharedBadge } from "@/components/media/shared-badge";
import {
  VirtualFolderDialog,
  type VirtualFolderDialogState,
} from "@/components/media/virtual-folder-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { SHARE_TARGETS_KEY, useShareTargets } from "@/hooks/use-share-targets";
import { useBatchDownload } from "@/hooks/use-batch-download";
import { useServerAction } from "@/hooks/use-server-action";
import { VIRTUAL_FOLDERS_KEY, useVirtualFolders } from "@/hooks/use-virtual-folders";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate } from "@/lib/format";
import { deleteVirtualFolder } from "@/lib/media/sharing.functions";
import type { VirtualFolder } from "@/lib/media/sharing-types";

export const Route = createFileRoute("/admin/_app/media/virtual/")({
  head: adminHead("Pastas virtuais"),
  beforeLoad: ({ context }) => requireAction(context, "media.view"),
  component: VirtualFoldersPage,
});

function VirtualFoldersPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const canUpdate = can(auth, "media.update");
  const canShare = can(auth, "media.share");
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
        description="Listas de ficheiros de pastas diferentes, por exemplo o que há para imprimir. Os ficheiros não saem de onde estão."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Multimédia", to: "/admin/media" },
          { label: "Pastas virtuais" },
        ]}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/admin/media">Voltar à multimédia</Link>
            </Button>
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
          aria-label="A carregar"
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
          description="Crie uma para juntar ficheiros de várias pastas, imprimir de uma vez ou enviar a uma gráfica."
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
            const shared = find("virtual_folder", folder.id);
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
                      {folder.assetCount === 1 ? "1 ficheiro" : `${folder.assetCount} ficheiros`}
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
                      className="absolute right-1 top-1 size-8"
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
                      Descarregar tudo (.zip)
                    </DropdownMenuItem>
                    {canShare ? (
                      <DropdownMenuItem
                        onSelect={() =>
                          setSharing({
                            mode: "create",
                            kind: "virtual_folder",
                            id: folder.id,
                            name: folder.name,
                          })
                        }
                      >
                        <Link2 className="size-4" aria-hidden="true" />
                        Partilhar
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
                        Eliminar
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
        title="Eliminar pasta virtual?"
        description={
          <p>
            A pasta «{removing?.name}» desaparece, e as ligações que a partilhavam deixam de
            funcionar. Os ficheiros não são apagados: continuam na biblioteca.
          </p>
        }
        confirmLabel="Eliminar pasta virtual"
        onConfirm={() =>
          removing
            ? removal.run(() => deleteVirtualFolder({ data: { id: removing.id } }), {
                success: `Pasta virtual «${removing.name}» eliminada.`,
                after: refresh,
              })
            : false
        }
      />
    </div>
  );
}
