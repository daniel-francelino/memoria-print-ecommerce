import { useState } from "react";
import { ArrowLeft, FolderPlus } from "lucide-react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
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
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { useShareTargets } from "@/hooks/shared/media/use-share-targets";
import { useVirtualFolders } from "@/hooks/shared/media/use-virtual-folders";
import { addToVirtualFolder, createVirtualFolder } from "@/lib/shared/media/sharing.functions";
import { EXPIRY_CHOICES, ShareKind } from "@/lib/shared/media/sharing-types";

const NEW = "__new__";

/**
 * Puts the chosen files in a virtual folder (an existing one, or a new one made here). Without
 * files it only picks the folder, to start collecting into it. Warns when the folder has an
 * active share link, because the files would become visible to whoever has it.
 */
export function AddToVirtualFolderDialog({
  open,
  onOpenChange,
  assetIds,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The files to add; empty to only pick the folder. */
  assetIds: string[];
  onDone: (result: {
    id: string;
    name: string;
    added: number;
    collect: boolean;
  }) => void | Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? (
          <Body assetIds={assetIds} onClose={() => onOpenChange(false)} onDone={onDone} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Body({
  assetIds,
  onClose,
  onDone,
}: {
  assetIds: string[];
  onClose: () => void;
  onDone: (result: {
    id: string;
    name: string;
    added: number;
    collect: boolean;
  }) => void | Promise<void>;
}) {
  const { folders, isLoading } = useVirtualFolders();
  const { find } = useShareTargets();
  const [choice, setChoice] = useState<string>("");
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("30");
  const [collect, setCollect] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const creating = choice === NEW || (choice === "" && !isLoading && folders.length === 0);
  const selected = creating ? undefined : folders.find((folder) => folder.id === choice);
  const exposure = selected ? find(ShareKind.VirtualFolder, selected.id) : undefined;
  const count = assetIds.length;

  async function confirm() {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      let id = selected?.id;
      let folderName = selected?.name ?? "";
      if (creating) {
        const created = await createVirtualFolder({
          data: {
            name,
            ...(expiry === "never"
              ? { mode: "never" as const }
              : { mode: "days" as const, days: Number(expiry) }),
          },
        });
        if (!created.ok) {
          setError(created.message);
          return;
        }
        id = created.id;
        folderName = name.trim();
      }
      if (!id) {
        setError("Escolha uma pasta virtual.");
        return;
      }

      let added = 0;
      if (count > 0) {
        const result = await addToVirtualFolder({ data: { id, assetIds } });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        added = result.added;
        toast.success(
          added === 0
            ? "Os arquivos já estavam na pasta."
            : added === 1
              ? `1 arquivo adicionado a «${folderName}».`
              : `${added} arquivos adicionados a «${folderName}».`,
        );
      }
      onClose();
      await onDone({ id, name: folderName, added, collect });
    } catch {
      setError("Não foi possível concluir. Verifique sua conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const blocked =
    busy ||
    (creating ? name.trim() === "" : !selected) ||
    (exposure !== undefined && (count > 0 || collect) && !acknowledged);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <FolderPlus className="size-5 text-muted-foreground" aria-hidden="true" />
          {count > 0
            ? `Adicionar ${count === 1 ? "1 arquivo" : `${count} arquivos`} a uma pasta virtual`
            : "Recolher arquivos"}
        </DialogTitle>
        <DialogDescription>
          Os arquivos ficam onde estão: a pasta virtual só os lista, por exemplo para imprimir ou
          enviar de uma vez.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {folders.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="virtual-target">Pasta virtual</Label>
            <Select value={choice} onValueChange={setChoice}>
              <SelectTrigger id="virtual-target" disabled={busy}>
                <SelectValue placeholder="Escolha uma pasta" />
              </SelectTrigger>
              <SelectContent>
                {folders.map((folder) => (
                  <SelectItem key={folder.id} value={folder.id}>
                    {folder.name} ({folder.assetCount})
                  </SelectItem>
                ))}
                <SelectItem value={NEW}>Nova pasta virtual…</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {creating ? (
          <>
            <Field
              id="virtual-new-name"
              label="Nome da nova pasta"
              required
              maxLength={60}
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="space-y-1.5">
              <Label htmlFor="virtual-new-expiry">Duração</Label>
              <Select value={expiry} onValueChange={setExpiry}>
                <SelectTrigger id="virtual-new-expiry" disabled={busy}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPIRY_CHOICES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        ) : null}

        {exposure ? (
          <Alert>
            <AlertDescription className="space-y-2">
              <p>Esta pasta virtual tem um link ativo: quem a tiver passa a ver estes arquivos.</p>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={acknowledged}
                  onCheckedChange={(checked) => setAcknowledged(checked === true)}
                  className="mt-0.5"
                />
                Compreendo e quero adicionar.
              </label>
            </AlertDescription>
          </Alert>
        ) : null}

        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={collect}
            disabled={busy}
            onCheckedChange={(checked) => setCollect(checked === true)}
          />
          Continuar a recolher arquivos para esta pasta
        </label>

        <FormError message={error} />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" /> Voltar{" "}
        </Button>
        <Button type="button" disabled={blocked} onClick={() => void confirm()}>
          <FolderPlus aria-hidden="true" />
          {busy ? "Salvando…" : count > 0 ? "Adicionar" : "Começar a recolher"}
        </Button>
      </DialogFooter>
    </>
  );
}
