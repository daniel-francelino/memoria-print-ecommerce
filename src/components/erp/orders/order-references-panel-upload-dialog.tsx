import { ArrowLeft, CheckCircle2, CircleAlert, ImagePlus, Loader2, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { IconButton } from "@/components/shared/admin/icon-button";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useFileDrop } from "@/hooks/shared/media/use-file-drop";
import { useOrderAttachmentUpload } from "@/hooks/erp/orders/use-order-attachment-upload";
import {
  MAX_DOCUMENT_BYTES,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_BYTES,
  MEDIA_MIME_TYPES,
  formatBytes,
} from "@/lib/shared/media/limits";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";

const WHOLE_ORDER = "order";

export function UploadDialog({
  order,
  open,
  remaining,
  onClose,
  onUploaded,
}: {
  order: OrderDetail;
  open: boolean;
  remaining: number;
  onClose: () => void;
  onUploaded: () => Promise<unknown>;
}) {
  const upload = useOrderAttachmentUpload(order.id);
  const inputRef = useRef<HTMLInputElement>(null);
  const [itemId, setItemId] = useState(WHOLE_ORDER);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const drop = useFileDrop({ onFiles: upload.add, disabled: busy });
  const queued = upload.items.filter((item) => item.status === "queued").length;
  const failed = upload.items.filter((item) => item.status === "failed").length;

  function close() {
    if (busy) return;
    upload.clear();
    setItemId(WHOLE_ORDER);
    setNote("");
    onClose();
  }

  async function send() {
    if (busy || queued === 0) return;
    setBusy(true);
    try {
      const done = await upload.start(itemId === WHOLE_ORDER ? null : itemId, note.trim());
      if (done > 0) {
        await onUploaded();
        toast.success(done === 1 ? "Referência adicionada." : `${done} referências adicionadas.`);
      }
      // Files that went through leave the list; failed ones stay to be retried.
      if (failed === 0 && done > 0) {
        upload.clear();
        setNote("");
        onClose();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ImagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
            Adicionar referências
          </DialogTitle>
          <DialogDescription>
            Imagens JPEG, PNG ou WebP até {formatBytes(MAX_FILE_BYTES)} e PDF até{" "}
            {formatBytes(MAX_DOCUMENT_BYTES)}. Cabem mais {remaining} nesta encomenda; para mais,
            use um link.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {order.status === OrderStatus.Draft ? null : (
            <SelectField
              id="reference-item"
              label="Para qual item?"
              value={itemId}
              onValueChange={setItemId}
              disabled={busy}
              options={[
                { value: WHOLE_ORDER, label: "Encomenda toda" },
                ...order.lines.map((line) => ({
                  value: line.id,
                  label: `${line.lineNo}. ${line.productName} · ${line.description}`,
                })),
              ]}
            />
          )}

          <div
            {...drop.handlers}
            className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center ${
              drop.active ? "border-primary bg-accent" : "border-border"
            }`}
          >
            <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-foreground">Arraste os arquivos para cá</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || upload.items.length >= MAX_FILES_PER_UPLOAD}
              onClick={() => inputRef.current?.click()}
            >
              Escolher arquivos
            </Button>
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              accept={MEDIA_MIME_TYPES.join(",")}
              onChange={(event) => {
                upload.add(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </div>

          {upload.items.length > 0 ? (
            <ul className="space-y-2">
              {upload.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                >
                  {item.status === "uploading" ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                  ) : item.status === "done" ? (
                    <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : item.status === "failed" ? (
                    <CircleAlert className="size-4 shrink-0 text-destructive" aria-hidden="true" />
                  ) : (
                    <Upload className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-foreground">{item.file.name}</span>
                    <span
                      className={`block text-xs ${item.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      {item.status === "failed"
                        ? item.error
                        : item.status === "done"
                          ? "Enviado"
                          : item.status === "uploading"
                            ? "Enviando…"
                            : formatBytes(item.file.size)}
                    </span>
                  </span>
                  {item.status !== "uploading" && item.status !== "done" ? (
                    <IconButton
                      label={`Tirar ${item.file.name} da lista`}
                      icon={X}
                      onClick={() => upload.remove(item.id)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {queued > remaining ? (
            <p role="alert" className="text-sm text-destructive">
              Só cabem mais {remaining} arquivo{remaining === 1 ? "" : "s"}. Tire alguns da lista ou
              adicione um link que reúna todos.
            </p>
          ) : null}

          <TextField
            id="reference-note"
            label="Observação"
            tip={{
              label: "Sobre a observação",
              content:
                "Opcional. Vale para todos os arquivos deste envio, por exemplo: «quero esta paleta de cores». Dá para editar depois, arquivo a arquivo.",
            }}
            maxLength={300}
            value={note}
            disabled={busy}
            onValueChange={setNote}
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={close}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          {failed > 0 && queued === 0 ? (
            <Button type="button" variant="outline" disabled={busy} onClick={upload.retryFailed}>
              Tentar de novo
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={busy || queued === 0 || queued > remaining}
            onClick={() => void send()}
          >
            <Upload aria-hidden="true" />
            {busy ? "Enviando…" : queued > 1 ? `Enviar ${queued} arquivos` : "Enviar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
