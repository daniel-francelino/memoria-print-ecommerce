import { useState } from "react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { moveMedia } from "@/lib/shared/media/media.functions";
import type { MediaFolder } from "@/lib/shared/media/types";

import { UploadPanel } from "./upload-panel";

/** Upload dialog of the library: new files go to the open folder; it cannot close mid-upload. */
export function MediaUploadDialog({
  open,
  onOpenChange,
  folder,
  canMove,
  exposed = false,
  initialFiles,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The open folder, where new files are put. */
  folder: MediaFolder | undefined;
  /** The user may move files (needed to put them in the open folder). */
  canMove: boolean;
  /** The open folder has an active share link: new files become visible through it. */
  exposed?: boolean;
  /** Files dropped on the library: they are uploaded as soon as the dialog opens. */
  initialFiles?: File[] | undefined;
  onUploaded: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Enviar arquivos</DialogTitle>
          <DialogDescription>
            {folder
              ? `Os arquivos novos ficam na pasta «${folder.name}».`
              : "Adicione imagens e PDF à biblioteca para os usar em produtos, coleções e variações."}
            {exposed
              ? " Esta pasta tem uma link de compartilhamento ativa: os arquivos novos ficam acessíveis a quem a tiver."
              : ""}
          </DialogDescription>
        </DialogHeader>
        <UploadPanel
          initialFiles={initialFiles}
          onBusyChange={setBusy}
          onUploaded={async (outcomes) => {
            // New files go to the open folder; a duplicate keeps the place it already had.
            if (folder && canMove) {
              const fresh = outcomes
                .filter((outcome) => !outcome.reused)
                .map((outcome) => outcome.assetId);
              if (fresh.length > 0) {
                const moved = await moveMedia({ data: { assetIds: fresh, folderId: folder.id } });
                if (!moved.ok) toast.error(moved.message);
              }
            }
            await onUploaded();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
