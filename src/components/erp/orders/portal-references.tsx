import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/shared/admin/auth-shell";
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
import { useFileDrop } from "@/hooks/shared/media/use-file-drop";
import { usePortalReferenceUpload } from "@/hooks/erp/orders/use-portal-reference-upload";
import { formatDate } from "@/lib/shared/format";
import {
  MAX_DOCUMENT_BYTES,
  MAX_FILE_BYTES,
  MEDIA_MIME_TYPES,
  formatBytes,
  isDocumentMime,
} from "@/lib/shared/media/limits";
import {
  addPortalReferenceLink,
  listPortalReferences,
  removePortalReference,
  removePortalReferenceLink,
} from "@/lib/erp/orders/portal-references.functions";
import {
  PORTAL_MAX_FILES_PER_SEND,
  portalReferenceFailure,
  type PortalReferenceAnswer,
  type PortalReferences,
  type PortalReferencesResult,
} from "@/lib/erp/orders/portal-references-types";

const URL_PATTERN = /^https?:\/\/\S+$/i;

const isReady = (value: PortalReferencesResult | null | undefined): value is PortalReferences =>
  value?.state === "ok";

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
      <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
        <ImagePlus className="size-5 text-muted-foreground" aria-hidden="true" />
        Suas referências
      </h2>

      {data.open ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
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
        </div>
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

function UploadDialog({
  token,
  open,
  remaining,
  onClose,
  onUploaded,
}: {
  token: string;
  open: boolean;
  remaining: number;
  onClose: () => void;
  onUploaded: () => Promise<unknown>;
}) {
  const upload = usePortalReferenceUpload(token);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const drop = useFileDrop({ onFiles: upload.add, disabled: busy });
  const queued = upload.items.filter((item) => item.status === "queued").length;
  const failed = upload.items.filter((item) => item.status === "failed").length;
  const limit = Math.min(remaining, PORTAL_MAX_FILES_PER_SEND);

  function close() {
    if (busy) return;
    upload.clear();
    onClose();
  }

  async function send() {
    if (busy || queued === 0) return;
    setBusy(true);
    try {
      const done = await upload.start();
      if (done > 0) {
        await onUploaded();
        toast.success("Recebemos! A equipe vai olhar com carinho.");
      }
      // Files that went through leave the list; failed ones stay to be tried again.
      if (done > 0 && failed === 0) {
        upload.clear();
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
            Enviar imagens
          </DialogTitle>
          <DialogDescription>
            Imagens JPEG, PNG ou WebP até {formatBytes(MAX_FILE_BYTES)} e PDF até{" "}
            {formatBytes(MAX_DOCUMENT_BYTES)}. Cabem mais {remaining} arquivo
            {remaining === 1 ? "" : "s"}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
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
              disabled={busy || upload.items.length >= limit}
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
              adicione um link com todos.
            </p>
          ) : null}
        </div>

        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <div className="flex gap-2">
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
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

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

function LinkForm({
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
        ? portalReferenceFailure[result.state as keyof typeof portalReferenceFailure]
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
        <Button type="submit" form="portal-link-form" disabled={busy}>
          <Plus aria-hidden="true" />
          {busy ? "Enviando…" : "Adicionar link"}
        </Button>
      </DialogFooter>
    </>
  );
}
