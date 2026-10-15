import { ChevronRight, Folder } from "lucide-react";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/shared/ui/skeleton";
import type { MediaFolder } from "@/lib/shared/media/types";
import { cn } from "@/lib/shared/utils";

import { FolderDropZone } from "./media-dnd";
import { SharedBadge } from "./shared-badge";

/** A folder of the library as a card: icon, name and how many images it holds. */
export function FolderTile({
  folder,
  onOpen,
  shared,
}: {
  folder: MediaFolder;
  onOpen: () => void;
  /** The folder is visible through an active share link. */
  shared?: { expiresAt: string | null } | undefined;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-4 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Folder className="size-10 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block truncate text-base font-medium text-foreground">{folder.name}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {folder.assetCount === 1 ? "1 arquivo" : `${folder.assetCount} arquivos`}
          {shared ? <SharedBadge expiresAt={shared.expiresAt} /> : null}
        </span>
      </span>
    </button>
  );
}

const crumb =
  "rounded px-1 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Breadcrumb of the open folder, root first. While searching it says the search is global.
 * With `droppable`, each crumb accepts images dragged onto it (needs a `DndContext` above).
 */
export function FolderTrail({
  trail,
  searching,
  isLoading = false,
  onOpen,
  droppable = false,
}: {
  trail: MediaFolder[];
  searching: boolean;
  isLoading?: boolean;
  /** `undefined` opens the root of the library. */
  onOpen: (folderId: string | undefined) => void;
  droppable?: boolean;
}) {
  const target = (folderId: string | null, node: ReactNode) =>
    droppable ? (
      <FolderDropZone folderId={folderId} className="inline-flex rounded-md">
        {node}
      </FolderDropZone>
    ) : (
      node
    );

  return (
    <nav
      aria-label="Pasta aberta"
      aria-busy={isLoading || undefined}
      className="flex flex-wrap items-center gap-1 text-sm"
    >
      {isLoading ? (
        <>
          <span className="sr-only">Carregando pastas</span>
          <Skeleton className="h-4 w-20" aria-hidden="true" />
          <Skeleton className="h-4 w-4 rounded-full" aria-hidden="true" />
          <Skeleton className="h-4 w-28" aria-hidden="true" />
        </>
      ) : searching ? (
        <span className="text-muted-foreground">Resultados da pesquisa em toda a biblioteca</span>
      ) : (
        <>
          {target(
            null,
            <button
              type="button"
              onClick={() => onOpen(undefined)}
              className={cn(
                crumb,
                trail.length === 0 ? "font-medium text-foreground" : "text-muted-foreground",
              )}
              aria-current={trail.length === 0 ? "page" : undefined}
            >
              Biblioteca
            </button>,
          )}
          {trail.map((node, index) => (
            <span key={node.id} className="flex items-center gap-1">
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              {target(
                node.id,
                <button
                  type="button"
                  onClick={() => onOpen(node.id)}
                  aria-current={index === trail.length - 1 ? "page" : undefined}
                  className={cn(
                    crumb,
                    index === trail.length - 1
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {node.name}
                </button>,
              )}
            </span>
          ))}
        </>
      )}
    </nav>
  );
}
