import { useState } from "react";
import { ArrowLeft, Folder, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { createMediaFolder, renameMediaFolder } from "@/lib/shared/media/media.functions";
import type { MediaFolder } from "@/lib/shared/media/types";

export type FolderDialogState = { mode: "create" | "rename"; folder?: MediaFolder } | null;

/** Creates a folder inside `parent` (the open one), or renames an existing folder. */
export function FolderNameDialog({
  state,
  parent,
  exposed = false,
  onClose,
  onDone,
}: {
  state: FolderDialogState;
  parent: MediaFolder | undefined;
  /** The parent is visible through a share link that includes subfolders. */
  exposed?: boolean;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seenState, setSeenState] = useState<FolderDialogState>(null);

  // Start from the folder's own name whenever the dialog opens.
  if (state !== seenState) {
    setSeenState(state);
    setName(state?.mode === "rename" ? (state.folder?.name ?? "") : "");
    setError(null);
  }

  async function submit() {
    if (!state || busy) return;
    const clean = name.trim();
    if (!clean) {
      setError("Indique o nome da pasta.");
      return;
    }
    setBusy(true);
    const result =
      state.mode === "create"
        ? await createMediaFolder({ data: { parentId: parent?.id ?? null, name: clean } })
        : await renameMediaFolder({ data: { id: state.folder?.id ?? "", name: clean } });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(state.mode === "create" ? "Pasta criada." : "Pasta renomeada.");
    onClose();
    await onDone();
  }

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Folder className="size-5 text-muted-foreground" aria-hidden="true" />
            {state?.mode === "rename" ? "Renomear pasta" : "Nova pasta"}
          </DialogTitle>
          <DialogDescription>
            {state?.mode === "create"
              ? parent
                ? `Fica dentro de «${parent.name}».${exposed ? " Esta pasta tem uma link de compartilhamento ativa, por isso a nova pasta também ficará acessível a quem a tiver." : ""}`
                : "Fica na raiz da biblioteca."
              : "Os arquivos e as utilizações não mudam."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="space-y-1.5"
        >
          <Label htmlFor="folder-name">Nome</Label>
          <Input
            id="folder-name"
            autoFocus
            maxLength={60}
            value={name}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          <p className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {error ?? `${name.length}/60 caracteres`}
          </p>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            <Save aria-hidden="true" />
            {busy ? "Salvando…" : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
