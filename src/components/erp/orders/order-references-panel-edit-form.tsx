import { ArrowLeft, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { updateOrderAttachment } from "@/lib/erp/orders/attachments.functions";
import { type OrderAttachment } from "@/lib/erp/orders/attachments-types";

export function EditForm({
  attachment,
  onClose,
  onSaved,
}: {
  attachment: OrderAttachment;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [title, setTitle] = useState(attachment.title);
  const [note, setNote] = useState(attachment.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    if (!title.trim()) {
      setError("Indique um título.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await updateOrderAttachment({
        data: { id: attachment.id, title, ...(note.trim() ? { note } : {}) },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Referência salva.");
      await onSaved();
      onClose();
    } catch {
      setError("Não foi possível salvar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Pencil className="size-5 text-muted-foreground" aria-hidden="true" />
          Editar referência
        </DialogTitle>
        <DialogDescription>O arquivo não muda: só o título e a observação.</DialogDescription>
      </DialogHeader>
      <form
        id="reference-edit-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextField
          id="reference-title"
          label="Título"
          required
          maxLength={120}
          value={title}
          disabled={busy}
          error={error ?? undefined}
          onValueChange={setTitle}
        />
        <TextField
          id="reference-edit-note"
          label="Observação"
          maxLength={300}
          value={note}
          disabled={busy}
          onValueChange={setNote}
        />
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="reference-edit-form" loading={busy} loadingLabel="Salvando…">
          Salvar
        </Button>
      </DialogFooter>
    </>
  );
}
