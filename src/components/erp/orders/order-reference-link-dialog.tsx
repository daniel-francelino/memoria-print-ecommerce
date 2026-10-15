import { ArrowLeft, Link2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { TextField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { addOrderReferenceLink } from "@/lib/erp/orders/attachments.functions";
import { MAX_ORDER_ATTACHMENTS } from "@/lib/erp/orders/attachments-types";

/** Adds a link (a drive folder, a transfer) that holds the references that do not fit as files. */
export function OrderReferenceLinkDialog({
  orderId,
  open,
  onClose,
  onAdded,
}: {
  orderId: string;
  open: boolean;
  onClose: () => void;
  onAdded: () => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {open ? <LinkForm orderId={orderId} onClose={onClose} onAdded={onAdded} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const URL_PATTERN = /^https?:\/\/\S+$/i;

function LinkForm({
  orderId,
  onClose,
  onAdded,
}: {
  orderId: string;
  onClose: () => void;
  onAdded: () => Promise<unknown>;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; url?: string; form?: string }>({});

  async function save() {
    if (busy) return;
    const next: typeof errors = {};
    if (!title.trim()) next.title = "Indique um título.";
    if (!URL_PATTERN.test(url.trim())) {
      next.url = "Indique um endereço que comece com http:// ou https://.";
    }
    setErrors(next);
    if (next.title || next.url) return;

    setBusy(true);
    try {
      const result = await addOrderReferenceLink({
        data: { orderId, title, url, ...(note.trim() ? { note } : {}) },
      });
      if (!result.ok) {
        setErrors({ form: result.message });
        return;
      }
      toast.success("Link adicionado.");
      await onAdded();
      onClose();
    } catch {
      setErrors({ form: "Não foi possível salvar. Tente de novo." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
          Adicionar link de referência
        </DialogTitle>
        <DialogDescription>
          Para quando há mais de {MAX_ORDER_ATTACHMENTS} imagens ou arquivos: cole o endereço de uma
          pasta (Drive, Dropbox, WeTransfer…) que reúna todos. Confira que o link está aberto para
          quem for ver.
        </DialogDescription>
      </DialogHeader>
      <form
        id="reference-link-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <TextField
          id="reference-link-title"
          label="Título"
          required
          maxLength={120}
          placeholder="Ex.: Fotos da viagem a Paris"
          value={title}
          disabled={busy}
          error={errors.title}
          onValueChange={setTitle}
        />
        <TextField
          id="reference-link-url"
          label="Endereço do link"
          required
          maxLength={500}
          placeholder="https://"
          value={url}
          disabled={busy}
          error={errors.url}
          onValueChange={setUrl}
        />
        <TextField
          id="reference-link-note"
          label="Observação"
          maxLength={300}
          value={note}
          disabled={busy}
          onValueChange={setNote}
        />
        {errors.form ? (
          <p role="alert" className="text-sm text-destructive">
            {errors.form}
          </p>
        ) : null}
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="reference-link-form" disabled={busy}>
          <Plus aria-hidden="true" />
          {busy ? "Adicionando…" : "Adicionar link"}
        </Button>
      </DialogFooter>
    </>
  );
}
