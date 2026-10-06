import { ChevronRight, Folder } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMediaFolders } from "@/hooks/use-media-folders";
import { moveMedia } from "@/lib/media/media.functions";

import { FolderTrail } from "./media-folder-parts";

/**
 * Chooses where the selected files go. Navigate into folders (they can be nested) and confirm
 * to move the files into the folder you are looking at.
 */
export function MoveMediaDialog({
  open,
  onOpenChange,
  assetIds,
  currentId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetIds: string[];
  /** The folder the files are in now (moving there would do nothing). */
  currentId: string | null;
  onDone: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const { trail, children, current } = useMediaFolders(target, open);

  // Start at the root of the library every time the dialog opens.
  useEffect(() => {
    if (open) setTarget(null);
  }, [open]);

  const same = target === currentId;
  const count = assetIds.length;

  async function confirm() {
    if (busy || same) return;
    setBusy(true);
    const result = await moveMedia({ data: { assetIds, folderId: target } });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(result.moved === 1 ? "1 ficheiro movido." : `${result.moved} ficheiros movidos.`);
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mover {count === 1 ? "1 ficheiro" : `${count} ficheiros`}</DialogTitle>
          <DialogDescription>
            Abra a pasta de destino e confirme. Os ficheiros mantêm as utilizações em produtos,
            coleções e variações.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <FolderTrail trail={trail} searching={false} onOpen={(id) => setTarget(id ?? null)} />

          <ul className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-border bg-muted/40 p-2">
            {children.map((folder) => (
              <li key={folder.id}>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-between"
                  disabled={busy}
                  onClick={() => setTarget(folder.id)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Folder aria-hidden="true" />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <ChevronRight className="text-muted-foreground" aria-hidden="true" />
                </Button>
              </li>
            ))}
            {children.length === 0 ? (
              <li className="px-2 py-3 text-sm text-muted-foreground">
                {current
                  ? "Esta pasta não tem subpastas."
                  : "Ainda não há pastas. Crie uma com «Nova pasta»."}
              </li>
            ) : null}
          </ul>

          <p className="text-sm text-muted-foreground" aria-live="polite">
            {same
              ? "Os ficheiros já estão aqui. Abra outra pasta."
              : `Destino: ${current ? `«${current.name}»` : "raiz da biblioteca"}`}
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="button" disabled={busy || same} onClick={() => void confirm()}>
            {busy ? "A mover…" : "Mover para aqui"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
