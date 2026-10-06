import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MediaFolder } from "@/lib/media/types";

import { FolderDropZone } from "./media-dnd";
import { FolderTile } from "./media-folder-parts";

/**
 * The subfolders of the open folder. With `onRename` / `onDelete` each one gets an actions menu;
 * with `droppable` images can be dropped on them (needs a `DndContext` above).
 */
export function MediaFolderGrid({
  folders,
  onOpen,
  onRename,
  onDelete,
  droppable = false,
}: {
  folders: MediaFolder[];
  onOpen: (folderId: string) => void;
  onRename?: (folder: MediaFolder) => void;
  onDelete?: (folder: MediaFolder) => void;
  droppable?: boolean;
}) {
  if (folders.length === 0) return null;

  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {folders.map((folder) => {
        const tile = <FolderTile folder={folder} onOpen={() => onOpen(folder.id)} />;
        return (
          <li key={folder.id} className="group relative">
            {droppable ? <FolderDropZone folderId={folder.id}>{tile}</FolderDropZone> : tile}
            {onRename || onDelete ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1 size-8"
                    aria-label={`Ações da pasta ${folder.name}`}
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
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
                      Eliminar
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
