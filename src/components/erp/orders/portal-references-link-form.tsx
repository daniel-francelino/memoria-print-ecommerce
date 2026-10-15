import { ArrowLeft, Link2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/admin/auth-shell";
import { Button } from "@/components/shared/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/shared/ui/dialog";
import { addPortalReferenceLink } from "@/lib/erp/orders/portal-references.functions";
import { portalReferenceFailure, type PortalReferenceAnswer } from "@/lib/erp/orders/portal-references-types";

const URL_PATTERN = /^https?:\/\/\S+$/i;

export function LinkForm({
  token,
  onClose,
  onAdded,
}: {
  token: string;
  onClose: () => void;
  onAdded: () => Promise<unknown>;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; url?: string; form?: string }>({});

  async function save() {
    if (busy) return;
    const next: typeof errors = {};
    if (!title.trim()) next.title = "Dê um nome ao link.";
    if (!URL_PATTERN.test(url.trim())) {
      next.url = "Indique um endereço que comece com http:// ou https://.";
    }
    setErrors(next);
    if (next.title || next.url) return;

    setBusy(true);
    let result: PortalReferenceAnswer | null;
    try {
      result = await addPortalReferenceLink({ data: { token, title, url } });
    } catch {
      result = null;
    }
    setBusy(false);

    if (result?.state === "ok") {
      toast.success("Recebemos! A equipe vai olhar com carinho.");
      onClose();
      await onAdded();
      return;
    }
    setErrors({
      form: result
        ? portalReferenceFailure[result.state]
        : "Não foi possível enviar. Verifique sua conexão e tente de novo.",
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Link2 className="size-5 text-muted-foreground" aria-hidden="true" />
          Adicionar link
        </DialogTitle>
        <DialogDescription>
          Cole o endereço de uma pasta (Drive, Dropbox, WeTransfer…) com todas as imagens ou
          arquivos. Confira que o link está aberto para quem tem o endereço.
        </DialogDescription>
      </DialogHeader>
      <form
        id="portal-link-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field
          id="portal-link-title"
          label="Nome do link"
          maxLength={120}
          placeholder="Ex.: Fotos da viagem a Paris"
          error={errors.title}
          value={title}
          disabled={busy}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Field
          id="portal-link-url"
          label="Endereço do link"
          maxLength={500}
          placeholder="https://"
          inputMode="url"
          error={errors.url}
          value={url}
          disabled={busy}
          onChange={(event) => setUrl(event.target.value)}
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
        <Button type="submit" form="portal-link-form" loading={busy} loadingLabel="Enviando…">
          <Plus aria-hidden="true" />
          Adicionar link
        </Button>
      </DialogFooter>
    </>
  );
}
