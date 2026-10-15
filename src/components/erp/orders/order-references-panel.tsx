import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, ImagePlus, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { IconButton } from "@/components/shared/admin/icon-button";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Dialog, DialogContent } from "@/components/shared/ui/dialog";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatBytes, isDocumentMime } from "@/lib/shared/media/limits";
import {
  getOrderAttachmentLink,
  listOrderAttachments,
  listOrderReferenceLinks,
  removeOrderReferenceLink,
} from "@/lib/erp/orders/attachments.functions";
import {
  MAX_ORDER_ATTACHMENTS,
  MAX_ORDER_LINKS,
  type OrderAttachment,
} from "@/lib/erp/orders/attachments-types";
import { OrderReferenceLinkDialog } from "@/components/erp/orders/order-reference-link-dialog";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { EditForm } from "./order-references-panel-edit-form";
import { RemoveForm } from "./order-references-panel-remove-form";
import { UploadDialog } from "./order-references-panel-upload-dialog";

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
    <SectionCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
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
    </SectionCard>
  );
}
