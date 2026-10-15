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
  folder: MediaFolder | undefined;
  canMove: boolean;
  exposed?: boolean;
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
