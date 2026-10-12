import { ArrowLeft, ExternalLink, FileDown, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { IconButton } from "@/components/admin/icon-button";
import { TextAreaField } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { buildOrderPdf, documentKindLabels, type OrderDocumentKind } from "@/lib/orders/order-pdf";
import { OrderStatus, type OrderDetail } from "@/lib/orders/types";

type Preview = { url: string; fileName: string };

/**
 * The order as a PDF to send: a quote or the order itself. The preview is the real file, made again
 * whenever the type or the note changes, and the download is that same file. Costs and internal
 * notes are never part of it.
 */
export function OrderDocumentDialog({
  order,
  open,
  onOpenChange,
}: {
  order: OrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [kind, setKind] = useState<OrderDocumentKind>(
    order.status === OrderStatus.Draft ? "quote" : "order",
  );
  const [notes, setNotes] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const delayedNotes = useDebouncedValue(notes, 400);
  const version = useRef(0);

  // Makes the PDF when the dialog opens and again when what goes in it changes.
  useEffect(() => {
    if (!open) return;
    const mine = ++version.current;
    setBusy(true);
    setError(null);
    buildOrderPdf(order, { kind, notes: delayedNotes })
      .then(({ blob, fileName }) => {
        // An older request that finished late must not replace a newer preview.
        if (mine !== version.current) return;
        setPreview((previous) => {
          if (previous) URL.revokeObjectURL(previous.url);
          return { url: URL.createObjectURL(blob), fileName };
        });
      })
      .catch(() => {
        if (mine === version.current) setError("Não foi possível gerar o PDF. Tente de novo.");
      })
      .finally(() => {
        if (mine === version.current) setBusy(false);
      });
  }, [open, order, kind, delayedNotes]);

  // Closing frees the file.
  useEffect(() => {
    if (open) return;
    setPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous.url);
      return null;
    });
  }, [open]);

  function download() {
    if (!preview) return;
    const link = document.createElement("a");
    link.href = preview.url;
    link.download = preview.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileDown className="size-5 text-muted-foreground" aria-hidden="true" />
            Exportar em PDF
          </DialogTitle>
          <DialogDescription>
            Escolha o documento, confira a prévia e baixe o arquivo para enviar ao cliente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div role="group" aria-label="Tipo de documento" className="flex gap-1">
            {(Object.keys(documentKindLabels) as OrderDocumentKind[]).map((key) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={kind === key ? "default" : "outline"}
                aria-pressed={kind === key}
                onClick={() => setKind(key)}
              >
                {documentKindLabels[key]}
              </Button>
            ))}
          </div>
          <TextAreaField
            id="document-notes"
            label="Observações"
            tip={{
              label: "Sobre as observações",
              content:
                "Opcional. Aparece no fim do documento, por exemplo a chave Pix ou as condições do pedido.",
            }}
            value={notes}
            maxLength={500}
            rows={2}
            onValueChange={setNotes}
          />
        </div>

        <div className="relative">
          {preview ? (
            <iframe
              title={`Prévia do ${documentKindLabels[kind].toLowerCase()} ${order.number}`}
              src={`${preview.url}#toolbar=0&navpanes=0`}
              className="h-[52vh] w-full rounded-xl border border-border bg-muted"
            />
          ) : (
            <div className="flex h-[52vh] items-center justify-center rounded-xl border border-border bg-muted text-sm text-muted-foreground">
              {error ?? "Gerando o PDF…"}
            </div>
          )}
          {busy && preview ? (
            <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-card px-2 py-1 text-xs text-muted-foreground shadow">
              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              Atualizando
            </span>
          ) : null}
        </div>
        {error && preview ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          Se a prévia não aparecer (alguns celulares não mostram PDF aqui), use «Baixar PDF».
        </p>

        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <div className="flex items-center justify-end gap-2">
            {preview ? (
              <IconButton
                label="Abrir em outra aba"
                icon={ExternalLink}
                variant="outline"
                onClick={() => window.open(preview.url, "_blank", "noopener,noreferrer")}
              />
            ) : null}
            <Button type="button" disabled={!preview || busy} onClick={download}>
              <FileDown aria-hidden="true" />
              Baixar PDF
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
