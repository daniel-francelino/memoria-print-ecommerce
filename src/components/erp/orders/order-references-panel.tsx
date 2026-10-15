import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { IconButton } from "@/components/shared/admin/icon-button";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { useFileDrop } from "@/hooks/shared/media/use-file-drop";
import { useOrderAttachmentUpload } from "@/hooks/erp/orders/use-order-attachment-upload";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  MAX_DOCUMENT_BYTES,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_BYTES,
  MEDIA_MIME_TYPES,
  formatBytes,
  isDocumentMime,
} from "@/lib/shared/media/limits";
import {
  getOrderAttachmentLink,
  listOrderAttachments,
  listOrderReferenceLinks,
  removeOrderAttachment,
  removeOrderReferenceLink,
  updateOrderAttachment,
} from "@/lib/erp/orders/attachments.functions";
import {
  MAX_ORDER_ATTACHMENTS,
  MAX_ORDER_LINKS,
  type OrderAttachment,
} from "@/lib/erp/orders/attachments-types";
import { OrderReferenceLinkDialog } from "@/components/erp/orders/order-reference-link-dialog";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";

const WHOLE_ORDER = "order";

/** Reference images and files of the order, kept private to it (see docs/encomendas-acompanhamento-cliente.md). */
export function OrderReferencesPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const key = ["order-attachments", order.id];
  const canEdit =
    can(auth, "orders.update") &&
    order.status !== OrderStatus.Completed &&
    order.status !== OrderStatus.Cancelled;

  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState<OrderAttachment | null>(null);
  const [removing, setRemoving] = useState<OrderAttachment | null>(null);

  const query = useQuery({
    queryKey: key,
    queryFn: () => listOrderAttachments({ data: { orderId: order.id } }),
    // The signed links last a while; ask again when the person comes back to the tab.
    refetchOnWindowFocus: true,
  });
  const attachments = query.data?.ok ? query.data.attachments : [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const linksKey = ["order-reference-links", order.id];
  const linksQuery = useQuery({
    queryKey: linksKey,
    queryFn: () => listOrderReferenceLinks({ data: { orderId: order.id } }),
  });
  const links = linksQuery.data?.ok ? linksQuery.data.links : [];
  const refreshLinks = () => queryClient.invalidateQueries({ queryKey: linksKey });
  const [addingLink, setAddingLink] = useState(false);
  const full = attachments.length >= MAX_ORDER_ATTACHMENTS;

  const lineLabel = (itemId: string | null) => {
    if (!itemId) return "Encomenda toda";
    const line = order.lines.find((item) => item.id === itemId);
    return line ? `${line.lineNo}. ${line.productName} · ${line.description}` : "Item removido";
  };

  async function removeLink(id: string) {
    const result = await removeOrderReferenceLink({ data: { id } });
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success("Link removido.");
    await refreshLinks();
  }

  async function open(attachment: OrderAttachment) {
    // A tab opened by the click itself is not taken for a pop-up, even if the link comes later.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    const result = await getOrderAttachmentLink({ data: { id: attachment.id } });
    if (!result.ok) {
      tab?.close();
      toast.error(result.message);
      return;
    }
    if (tab) tab.location.href = result.url;
    else window.location.assign(result.url);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <ImagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
          Referências
        </h2>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={links.length >= MAX_ORDER_LINKS}
              onClick={() => setAddingLink(true)}
            >
              <Link2 aria-hidden="true" />
              Adicionar link
            </Button>
            <Button type="button" size="sm" disabled={full} onClick={() => setUploading(true)}>
              <Plus aria-hidden="true" />
              Adicionar arquivos
            </Button>
          </div>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {attachments.length} de {MAX_ORDER_ATTACHMENTS} arquivos.{" "}
        {full
          ? "Para mais imagens ou arquivos, adicione um link que reúna todos."
          : `Se forem mais de ${MAX_ORDER_ATTACHMENTS}, adicione um link (pasta do Drive, WeTransfer…) com tudo.`}
      </p>

      {query.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : query.data && !query.data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {query.data.message}
        </p>
      ) : attachments.length === 0 ? (
        <EmptyState
          icon={ImagePlus}
          title="Nenhuma referência ainda"
          description="Guarde aqui as imagens e os PDFs que o cliente mandou, como a foto, a paleta de cores ou o estilo desejado. Ficam só nesta encomenda."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {attachments.map((attachment) => {
            const document = isDocumentMime(attachment.mime);
            return (
              <li
                key={attachment.id}
                className="flex items-start gap-3 rounded-xl border border-border bg-background p-3"
              >
                {document ? (
                  <MediaThumb url={null} alt="" document className="size-16 shrink-0 rounded-lg" />
                ) : (
                  <ZoomableThumb
                    url={attachment.displayUrl ?? attachment.thumbUrl}
                    title={attachment.title}
                    className="size-16 rounded-lg"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="truncate text-sm font-medium text-foreground">{attachment.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {lineLabel(attachment.itemId)} · {formatBytes(attachment.sizeBytes)}
                  </p>
                  {attachment.note ? (
                    <p className="text-xs text-foreground">{attachment.note}</p>
                  ) : null}
                  {attachment.source === "customer" ? (
                    <Badge variant="outline">Enviada pelo cliente</Badge>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center">
                  <IconButton
                    label="Abrir arquivo"
                    icon={ExternalLink}
                    onClick={() => void open(attachment)}
                  />
                  {canEdit ? (
                    <>
                      <IconButton
                        label="Editar título e observação"
                        icon={Pencil}
                        onClick={() => setEditing(attachment)}
                      />
                      <IconButton
                        label="Remover referência"
                        icon={Trash2}
                        destructive
                        onClick={() => setRemoving(attachment)}
                      />
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {links.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-foreground">Links de referência</h3>
          <ul className="space-y-2">
            {links.map((link) => (
              <li
                key={link.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-background p-3"
              >
                <Link2 className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{link.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{link.url}</p>
                  {link.note ? <p className="text-xs text-foreground">{link.note}</p> : null}
                  {link.source === "customer" ? (
                    <Badge variant="outline">Enviado pelo cliente</Badge>
                  ) : null}
                </div>
                <Button asChild variant="ghost" size="icon">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir o link ${link.title}`}
                  >
                    <ExternalLink aria-hidden="true" />
                  </a>
                </Button>
                {canEdit ? (
                  <IconButton
                    label="Remover link"
                    icon={Trash2}
                    destructive
                    onClick={() => void removeLink(link.id)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <OrderReferenceLinkDialog
        orderId={order.id}
        open={addingLink}
        onClose={() => setAddingLink(false)}
        onAdded={refreshLinks}
      />
      <UploadDialog
        order={order}
        open={uploading}
        remaining={Math.max(MAX_ORDER_ATTACHMENTS - attachments.length, 0)}
        onClose={() => setUploading(false)}
        onUploaded={refresh}
      />
      <EditDialog attachment={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      <RemoveDialog
        attachment={removing}
        needsReason={order.status !== OrderStatus.Draft}
        onClose={() => setRemoving(null)}
        onRemoved={refresh}
      />
    </section>
  );
}

function UploadDialog({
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

function EditDialog({
  attachment,
  onClose,
  onSaved,
}: {
  attachment: OrderAttachment | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  // Remounted per attachment so the fields start with its own values.
  return (
    <Dialog open={attachment !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {attachment ? (
          <EditForm
            key={attachment.id}
            attachment={attachment}
            onClose={onClose}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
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
        <Button type="submit" form="reference-edit-form" disabled={busy}>
          {busy ? "Salvando…" : "Salvar"}
        </Button>
      </DialogFooter>
    </>
  );
}

function RemoveDialog({
  attachment,
  needsReason,
  onClose,
  onRemoved,
}: {
  attachment: OrderAttachment | null;
  needsReason: boolean;
  onClose: () => void;
  onRemoved: () => Promise<unknown>;
}) {
  return (
    <Dialog open={attachment !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {attachment ? (
          <RemoveForm
            key={attachment.id}
            attachment={attachment}
            needsReason={needsReason}
            onClose={onClose}
            onRemoved={onRemoved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RemoveForm({
  attachment,
  needsReason,
  onClose,
  onRemoved,
}: {
  attachment: OrderAttachment;
  needsReason: boolean;
  onClose: () => void;
  onRemoved: () => Promise<unknown>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    if (needsReason && !reason.trim()) {
      setError("Indique o motivo.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await removeOrderAttachment({
        data: { id: attachment.id, ...(reason.trim() ? { reason } : {}) },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Referência removida.");
      await onRemoved();
      onClose();
    } catch {
      setError("Não foi possível remover. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Trash2 className="size-5 text-muted-foreground" aria-hidden="true" />
          Remover referência
        </DialogTitle>
        <DialogDescription>
          «{attachment.title}» deixa de aparecer na encomenda.
          {needsReason ? " Como a encomenda já foi confirmada, o motivo fica no histórico." : ""}
        </DialogDescription>
      </DialogHeader>
      <form
        id="reference-remove-form"
        onSubmit={(event) => {
          event.preventDefault();
          void remove();
        }}
      >
        {needsReason ? (
          <TextField
            id="reference-reason"
            label="Motivo"
            required
            maxLength={300}
            value={reason}
            disabled={busy}
            error={error ?? undefined}
            onValueChange={setReason}
          />
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </form>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        <Button type="submit" form="reference-remove-form" variant="destructive" disabled={busy}>
          <Trash2 aria-hidden="true" />
          {busy ? "Removendo…" : "Remover"}
        </Button>
      </DialogFooter>
    </>
  );
}
