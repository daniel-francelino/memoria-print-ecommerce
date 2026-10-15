import { Download, Eye, FolderInput, Folders, Link2, MoreHorizontal, Trash2 } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";

/**
 * The actions of one file, in the corner of its card. Pass only the handlers the user may use:
 * an action without a handler is left out.
 */
export function MediaAssetMenu({
  title,
  onDetails,
  onDownload,
  onShare,
  onAddToVirtual,
  onMove,
  onDelete,
}: {
  title: string;
  onDetails: () => void;
  onDownload?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
  onAddToVirtual?: (() => void) | undefined;
  onMove?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const more = onShare ?? onAddToVirtual ?? onMove;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="size-8 pointer-coarse:size-11 rounded-full shadow-sm"
          aria-label={`Ações de ${title}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onDetails}>
          <Eye className="size-4" aria-hidden="true" />
          Ver detalhes
        </DropdownMenuItem>
        {onDownload ? (
          <DropdownMenuItem onSelect={onDownload}>
            <Download className="size-4" aria-hidden="true" />
            Baixar
          </DropdownMenuItem>
        ) : null}
        {onShare ? (
          <DropdownMenuItem onSelect={onShare}>
            <Link2 className="size-4" aria-hidden="true" />
            Compartilhar
          </DropdownMenuItem>
        ) : null}
        {onAddToVirtual ? (
          <DropdownMenuItem onSelect={onAddToVirtual}>
            <Folders className="size-4" aria-hidden="true" />
            Adicionar a pasta virtual…
          </DropdownMenuItem>
        ) : null}
        {onMove ? (
          <DropdownMenuItem onSelect={onMove}>
            <FolderInput className="size-4" aria-hidden="true" />
            Mover para…
          </DropdownMenuItem>
        ) : null}
        {onDelete ? (
          <>
            {more !== undefined || onDownload ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={onDelete}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Excluir
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
