import { ArrowLeft, ChevronRight, Folder, FolderInput } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/shared/ui/alert";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useMediaFolders } from "@/hooks/shared/media/use-media-folders";
import { useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { moveMedia } from "@/lib/shared/media/media.functions";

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
  const [acknowledged, setAcknowledged] = useState(false);
  const { folders, trail, children, current } = useMediaFolders(target, open);
  const { folderExposure } = useShareTargets(open);
  const exposure = folderExposure(folders, target);

  // Start at the root of the library every time the dialog opens.
  useEffect(() => {
    if (open) setTarget(null);
  }, [open]);
  // Opening another folder asks again: each one may or may not be shared.
  useEffect(() => setAcknowledged(false), [target]);

  const same = target === currentId;
  const count = assetIds.length;

  async function confirm() {
    if (busy || same || (exposure && !acknowledged)) return;
    setBusy(true);
    const result = await moveMedia({ data: { assetIds, folderId: target } });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(result.moved === 1 ? "1 arquivo movido." : `${result.moved} arquivos movidos.`);
    onOpenChange(false);
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderInput className="size-5 text-muted-foreground" aria-hidden="true" />
            Mover {count === 1 ? "1 arquivo" : `${count} arquivos`}
          </DialogTitle>
          <DialogDescription>
            Abra a pasta de destino e confirme. Os arquivos mantêm as utilizações em produtos,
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
              ? "Os arquivos já estão aqui. Abra outra pasta."
              : `Destino: ${current ? `«${current.name}»` : "raiz da biblioteca"}`}
          </p>
          {exposure ? (
            <Alert>
              <AlertDescription className="space-y-2">
                <p>
                  Esta pasta tem uma link de compartilhamento ativa: os arquivos movidos para aqui
                  ficam acessíveis a quem a tiver.
                </p>
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={acknowledged}
                    onCheckedChange={(checked) => setAcknowledged(checked === true)}
                    className="mt-0.5"
                  />
                  Compreendo e quero mover.
                </label>
              </AlertDescription>
            </Alert>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button
            type="button"
            disabled={busy || same || (exposure !== undefined && !acknowledged)}
            onClick={() => void confirm()} loading={busy} loadingLabel="Movendo…">
            <FolderInput aria-hidden="true" />
            Mover para aqui
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
