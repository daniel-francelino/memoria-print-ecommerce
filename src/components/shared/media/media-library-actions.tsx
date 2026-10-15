import {
  BrushCleaning,
  Download,
  FolderInput,
  FolderPlus,
  Folders,
  HardDrive,
  MoreHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import type { useBatchDownload } from "@/hooks/shared/media/use-batch-download";

export type MediaLibraryCan = { upload: boolean; update: boolean; delete: boolean };

export type MediaLibraryHandlers = {
  newFolder: () => void;
  upload: () => void;
  storage: () => void;
  addToVirtual: () => void;
  move: () => void;
  remove: () => void;
  cleanup: () => void;
};

export function MediaLibraryActions({
  can,
  selected,
  download,
  on,
}: {
  can: MediaLibraryCan;
  selected: string[];
  download: ReturnType<typeof useBatchDownload>;
  on: MediaLibraryHandlers;
}) {
  const hasSelection = selected.length > 0;
  return (
    <>
      {can.update ? (
        <Button variant="outline" onClick={on.newFolder}>
          <FolderPlus aria-hidden="true" />
          Nova pasta
        </Button>
      ) : null}
      {can.upload ? (
        <Button onClick={on.upload}>
          <Upload aria-hidden="true" />
          Enviar arquivos
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="icon" aria-label="Mais ações">
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem onSelect={on.storage}>
            <HardDrive className="size-4" aria-hidden="true" />
            Ver armazenamento
          </DropdownMenuItem>
          {hasSelection || can.delete ? <DropdownMenuSeparator /> : null}
          {hasSelection ? (
            <>
              <DropdownMenuItem
                disabled={download.busy}
                onSelect={() => void download.run({ assetIds: selected })}
              >
                <Download className="size-4" aria-hidden="true" />
                {download.progress && download.progress.total > 0
                  ? `Baixando ${download.progress.done}/${download.progress.total}`
                  : "Baixar"}
              </DropdownMenuItem>
              {can.update ? (
                <DropdownMenuItem onSelect={on.addToVirtual}>
                  <Folders className="size-4" aria-hidden="true" />
                  Adicionar a pasta virtual…
                </DropdownMenuItem>
              ) : null}
              {can.update ? (
                <DropdownMenuItem onSelect={on.move}>
                  <FolderInput className="size-4" aria-hidden="true" />
                  Mover para…
                </DropdownMenuItem>
              ) : null}
              {can.delete ? (
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={on.remove}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Excluir
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
          {hasSelection && can.delete ? <DropdownMenuSeparator /> : null}
          {can.delete ? (
            <DropdownMenuItem onSelect={on.cleanup}>
              <BrushCleaning className="size-4" aria-hidden="true" />
              Limpar uploads abandonados
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
