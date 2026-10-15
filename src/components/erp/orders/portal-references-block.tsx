import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, ImagePlus, Link2, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/shared/admin/icon-button";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Dialog, DialogContent } from "@/components/shared/ui/dialog";
import { formatDate } from "@/lib/shared/format";
import { formatBytes, isDocumentMime } from "@/lib/shared/media/limits";
import {
  listPortalReferences,
  removePortalReference,
  removePortalReferenceLink,
} from "@/lib/erp/orders/portal-references.functions";
import {
  portalReferenceFailure,
  type PortalReferenceAnswer,
  type PortalReferences,
  type PortalReferencesResult,
} from "@/lib/erp/orders/portal-references-types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { LinkForm } from "./portal-references-link-form";
import { UploadDialog } from "./portal-references-upload-dialog";

const isReady = (value: PortalReferencesResult | null | undefined): value is PortalReferences =>
  value?.state === "ok";

function LinkDialog({
  token,
  open,
  onClose,
  onAdded,
}: {
  token: string;
  open: boolean;
  onClose: () => void;
  onAdded: () => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {open ? <LinkForm token={token} onClose={onClose} onAdded={onAdded} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The references of the order on the tracking page: what the customer and the team attached, with a
 * way to send more images or PDFs (up to 5 in all) or a link that holds the rest. The customer can
 * only take back what they sent, and only while the work has not started.
 */
export function PortalReferencesBlock({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const key = ["order-references", token];
  const [uploading, setUploading] = useState(false);
  const [addingLink, setAddingLink] = useState(false);

  const query = useQuery({
    queryKey: key,
    queryFn: () => listPortalReferences({ data: { token } }),
    // The links to the pictures last 5 minutes: ask again before they run out.
    refetchInterval: 4 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const data = isReady(query.data) ? query.data : null;
  if (!data) return null;
  if (!data.open && data.files.length === 0 && data.links.length === 0) return null;

  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  async function take(action: Promise<PortalReferenceAnswer>, success: string) {
    const result = await action;
    if (result.state !== "ok") {
      toast.error(portalReferenceFailure[result.state]);
    } else {
      toast.success(success);
    }
    await refresh();
  }

  return (
    <section className="space-y-3" aria-label="Suas referências">
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <ImagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
        Suas referências
      </h2>

      {data.open ? (
        <SectionCard padding="sm" as="div" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Mande imagens ou PDFs que ajudem a criar o seu pedido: uma foto, as cores, o estilo.{" "}
            {data.remaining > 0
              ? `Cabem mais ${data.remaining} de 5 arquivos. Para mandar mais, adicione um link (pasta do Drive, WeTransfer…) com tudo.`
              : "Já temos 5 arquivos. Para mandar mais, adicione um link com todos."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={data.remaining < 1} onClick={() => setUploading(true)}>
              <Upload aria-hidden="true" />
              Enviar imagens
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={data.linksRemaining < 1}
              onClick={() => setAddingLink(true)}
            >
              <Link2 aria-hidden="true" />
              Adicionar link
            </Button>
          </div>
        </SectionCard>
      ) : null}

      {data.files.length > 0 ? (
        <ul className="space-y-2">
          {data.files.map((file) => (
            <li
              key={file.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              {isDocumentMime(file.mime) ? (
                <MediaThumb url={null} alt="" document className="size-14 shrink-0 rounded-lg" />
              ) : (
                <ZoomableThumb
                  url={file.displayUrl ?? file.thumbUrl}
                  title={file.title}
                  className="size-14 rounded-lg"
                />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="truncate text-sm font-medium text-foreground">{file.title}</p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.sizeBytes)} · {formatDate(file.createdAt)}
                </p>
                <Badge variant="outline">
                  {file.source === "customer" ? "Enviada por você" : "Da equipe"}
                </Badge>
              </div>
              {isDocumentMime(file.mime) && file.fileUrl ? (
                <Button asChild variant="ghost" size="icon">
                  <a
                    href={file.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir ${file.title}`}
                  >
                    <ExternalLink aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
              {data.open && file.source === "customer" ? (
                <IconButton
                  label="Remover"
                  icon={Trash2}
                  destructive
                  onClick={() =>
                    void take(
                      removePortalReference({ data: { token, id: file.id } }),
                      "Arquivo removido.",
                    )
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {data.links.length > 0 ? (
        <ul className="space-y-2">
          {data.links.map((link) => (
            <li
              key={link.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3"
            >
              <span
                aria-hidden="true"
                className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
              >
                <Link2 className="size-6" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="truncate text-sm font-medium text-foreground">{link.title}</p>
                <p className="truncate text-xs text-muted-foreground">{link.url}</p>
                <Badge variant="outline">
                  {link.source === "customer" ? "Enviado por você" : "Da equipe"}
                </Badge>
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
              {data.open && link.source === "customer" ? (
                <IconButton
                  label="Remover link"
                  icon={Trash2}
                  destructive
                  onClick={() =>
                    void take(
                      removePortalReferenceLink({ data: { token, id: link.id } }),
                      "Link removido.",
                    )
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <UploadDialog
        token={token}
        open={uploading}
        remaining={data.remaining}
        onClose={() => setUploading(false)}
        onUploaded={refresh}
      />
      <LinkDialog
        token={token}
        open={addingLink}
        onClose={() => setAddingLink(false)}
        onAdded={refresh}
      />
    </section>
  );
}
