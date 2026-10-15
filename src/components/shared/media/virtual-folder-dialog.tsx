import { useState, type FormEvent } from "react";
import { ArrowLeft, Folders, Save } from "lucide-react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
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
import { Textarea } from "@/components/shared/ui/textarea";
import { useFormSubmit } from "@/hooks/shared/use-form-submit";
import { createVirtualFolder, updateVirtualFolder } from "@/lib/shared/media/sharing.functions";
import {
  createVirtualFolderSchema,
  updateVirtualFolderSchema,
} from "@/lib/shared/media/sharing-schemas";
import { EXPIRY_CHOICES, expiryFields, type VirtualFolder } from "@/lib/shared/media/sharing-types";

export type VirtualFolderDialogState =
  { mode: "create" } | { mode: "edit"; folder: VirtualFolder } | null;

/**
 * Creates a virtual folder or edits one. A temporary folder only loses its list when it expires:
 * the files in it are never touched.
 */
export function VirtualFolderDialog({
  state,
  onClose,
  onDone,
}: {
  state: VirtualFolderDialogState;
  onClose: () => void;
  onDone: (id: string | null) => void | Promise<void>;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {state ? (
          <VirtualFolderForm
            key={state.mode === "edit" ? state.folder.id : "new"}
            state={state}
            onClose={onClose}
            onDone={onDone}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function VirtualFolderForm({
  state,
  onClose,
  onDone,
}: {
  state: NonNullable<VirtualFolderDialogState>;
  onClose: () => void;
  onDone: (id: string | null) => void | Promise<void>;
}) {
  const editing = state.mode === "edit" ? state.folder : null;
  const form = useFormSubmit();
  const [name, setName] = useState(editing?.name ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [expiry, setExpiry] = useState(editing ? "keep" : "30");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (editing) {
      void form.submit(
        updateVirtualFolderSchema,
        { id: editing.id, name, note: note || undefined, ...expiryFields(expiry) },
        (data) => updateVirtualFolder({ data }),
        async () => {
          toast.success("Pasta virtual salva.");
          await onDone(editing.id);
          onClose();
        },
      );
      return;
    }
    void form.submit(
      createVirtualFolderSchema,
      { name, note: note || undefined, ...expiryFields(expiry) },
      (data) => createVirtualFolder({ data }),
      async (result) => {
        toast.success("Pasta virtual criada.");
        await onDone(result.id);
        onClose();
      },
    );
  }

  return (
    <form ref={form.formRef} onSubmit={onSubmit} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Folders className="size-5 text-muted-foreground" aria-hidden="true" />
          {editing ? "Editar pasta virtual" : "Nova pasta virtual"}
        </DialogTitle>
        <DialogDescription>
          Junta arquivos de pastas diferentes numa só vista, por exemplo o que há para imprimir. Os
          arquivos não saem do lugar onde estão.
        </DialogDescription>
      </DialogHeader>

      <Field
        id="virtual-name"
        label="Nome"
        required
        autoFocus
        maxLength={60}
        error={form.errors["name"]}
        value={name}
        disabled={form.busy}
        onChange={(event) => setName(event.target.value)}
      />

      <div className="space-y-1.5">
        <Label htmlFor="virtual-note">Nota</Label>
        <Textarea
          id="virtual-note"
          rows={2}
          maxLength={300}
          value={note}
          disabled={form.busy}
          placeholder="Arquivos para a gráfica, entrega até sexta"
          onChange={(event) => setNote(event.target.value)}
        />
        {form.errors["note"] ? (
          <p className="text-xs text-destructive">{form.errors["note"]}</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="virtual-expiry">Duração</Label>
        <Select value={expiry} onValueChange={setExpiry}>
          <SelectTrigger id="virtual-expiry" disabled={form.busy}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {editing ? (
              <SelectItem value="keep">
                {editing.expiresAt ? "Manter o prazo atual" : "Manter sempre"}
              </SelectItem>
            ) : null}
            {EXPIRY_CHOICES.map((choice) => (
              <SelectItem key={choice.value} value={choice.value}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Ao fim do prazo só a lista desaparece; os arquivos ficam sempre na biblioteca.
        </p>
      </div>

      <FormError message={form.error} />

      <DialogFooter>
        <Button type="button" variant="outline" disabled={form.busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" /> Voltar{" "}
        </Button>
        <Button type="submit" disabled={form.busy}>
          <Save aria-hidden="true" />
          {form.busy ? "Salvando…" : editing ? "Salvar" : "Criar pasta"}
        </Button>
      </DialogFooter>
    </form>
  );
}
