import { Download, Link2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import type { MediaFolder } from "@/lib/shared/media/types";

import { FolderDropZone } from "./media-dnd";
import { FolderTile } from "./media-folder-parts";

/**
 * The subfolders of the open folder. With `onRename` / `onDelete` / `onDownload` each one gets an actions menu;
 * with `droppable` images can be dropped on them (needs a `DndContext` above).
 */
export function MediaFolderGrid({
  folders,
  isLoading = false,
  onOpen,
  onRename,
  onDelete,
  onDownload,
  onShare,
  sharedOf,
  droppable = false,
}: {
  folders: MediaFolder[];
  isLoading?: boolean;
  onOpen: (folderId: string) => void;
  onRename?: (folder: MediaFolder) => void;
  onDelete?: (folder: MediaFolder) => void;
  onDownload?: (folder: MediaFolder) => void;
  onShare?: (folder: MediaFolder) => void;
  /** The active share link that exposes a folder, if any (for the badge). */
  sharedOf?: (folder: MediaFolder) => { expiresAt: string | null } | undefined;
  droppable?: boolean;
}) {
  if (isLoading) {
    return (
      <ul
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
        role="status"
        aria-label="Carregando pastas"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <li key={index}>
            <Skeleton className="h-[4.75rem] w-full rounded-xl" />
          </li>
        ))}
      </ul>
    );
  }

  if (folders.length === 0) return null;

  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {folders.map((folder) => {
        const tile = (
          <FolderTile
            folder={folder}
            onOpen={() => onOpen(folder.id)}
            shared={sharedOf?.(folder)}
          />
        );
        return (
          <li key={folder.id} className="group relative">
            {droppable ? <FolderDropZone folderId={folder.id}>{tile}</FolderDropZone> : tile}
            {onRename || onDelete || onDownload || onShare ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1 size-8 pointer-coarse:size-11"
                    aria-label={`Ações da pasta ${folder.name}`}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {onDownload ? (
                    <DropdownMenuItem onSelect={() => onDownload(folder)}>
                      <Download className="size-4" aria-hidden="true" />
                      Baixar pasta (.zip)
                    </DropdownMenuItem>
                  ) : null}
                  {onShare ? (
                    <DropdownMenuItem onSelect={() => onShare(folder)}>
                      <Link2 className="size-4" aria-hidden="true" />
                      Compartilhar pasta
                    </DropdownMenuItem>
                  ) : null}
                  {onRename ? (
                    <DropdownMenuItem onSelect={() => onRename(folder)}>
                      <Pencil className="size-4" aria-hidden="true" />
                      Renomear
                    </DropdownMenuItem>
                  ) : null}
                  {onDelete ? (
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => onDelete(folder)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      Excluir
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
