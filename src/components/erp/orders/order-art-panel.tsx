import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Link2,
  Loader2,
  Palette,
  Send,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { OrderPortalDialog } from "@/components/erp/orders/order-portal-dialog";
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
import { formatDate, formatDateTime } from "@/lib/shared/format";
import { ArtState, artStateLabels, type StaffArtVersion } from "@/lib/erp/orders/art-types";
import { listOrderArt } from "@/lib/erp/orders/art.functions";
import { advanceOrderItem } from "@/lib/erp/orders/orders.functions";
import {
  OrderStatus,
  Stage,
  stageLabels,
  type OrderDetail,
  type OrderLine,
} from "@/lib/erp/orders/types";
import {
  MAX_DOCUMENT_BYTES,
  MAX_FILE_BYTES,
  MEDIA_MIME_TYPES,
  formatBytes,
  isDocumentMime,
} from "@/lib/shared/media/limits";

const ART_STAGES: Stage[] = [Stage.Creation, Stage.Approval, Stage.Production];

/** What happened to a version, in one line. */
const decisionText = (version: StaffArtVersion) => {
  if (version.state === ArtState.Approved) {
    return version.source === "team"
      ? `Aprovada pela equipe em ${formatDateTime(version.decidedAt ?? version.createdAt)}.`
      : `Aprovada por ${version.decidedBy} em ${formatDateTime(version.decidedAt ?? version.createdAt)}.`;
  }
  if (version.state === ArtState.AdjustmentsRequested) {
    return version.source === "team"
      ? "Ajustes registrados pela equipe."
      : `${version.decidedBy} pediu ajustes em ${formatDateTime(version.decidedAt ?? version.createdAt)}.`;
  }
  return null;
};

/** The art of each custom line: its versions, what the customer decided and the next step. */
export function OrderArtPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const key = ["order-art", order.id];
  const active = [OrderStatus.Confirmed, OrderStatus.InProgress, OrderStatus.Ready].includes(
    order.status as never,
  );
  const canUpload = can(auth, "orders.update") && active;
  const canAdvance = can(auth, "orders.change_status") && active;

  const [uploadFor, setUploadFor] = useState<OrderLine | null>(null);
  const [sharing, setSharing] = useState(false);
  const [busyLine, setBusyLine] = useState<string | null>(null);

  const query = useQuery({
    queryKey: key,
    queryFn: () => listOrderArt({ data: { orderId: order.id } }),
    enabled: order.status !== OrderStatus.Draft,
    refetchOnWindowFocus: true,
  });
  const versions = query.data?.ok ? query.data.versions : [];

  if (order.status === OrderStatus.Draft) return null;
  const lines = order.lines.filter(
    (line) => line.artApproval || versions.some((version) => version.itemId === line.id),
  );
  if (lines.length === 0) return null;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: key });
    await queryClient.invalidateQueries({ queryKey: ["order-chat", order.id] });
    await router.invalidate();
  };

  async function askApproval(line: OrderLine) {
    if (busyLine) return;
    setBusyLine(line.id);
    try {
      const result = await advanceOrderItem({
        data: { itemId: line.id, action: "request_approval" },
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Aprovação pedida. Envie o link da encomenda ao cliente.");
      await refresh();
      setSharing(true);
    } finally {
      setBusyLine(null);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5" aria-label="Arte">
      <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
        <Palette className="size-5 text-muted-foreground" aria-hidden="true" />
        Arte
      </h2>

      {query.isLoading ? <Skeleton className="h-20 w-full" /> : null}
      {query.data && !query.data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {query.data.message}
        </p>
      ) : null}

      {lines.map((line) => {
        const own = versions.filter((version) => version.itemId === line.id);
        const latest = own[0];
        const canSend = canUpload && ART_STAGES.includes(line.stage);
        return (
          <div
            key={line.id}
            className="space-y-3 rounded-xl border border-border bg-background p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-foreground">
                {line.lineNo}. {line.productName} · {line.description}
              </p>
              <Badge variant="outline">{stageLabels[line.stage]}</Badge>
            </div>

            {own.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ainda não há arte para esta linha.</p>
            ) : (
              <ul className="space-y-2">
                {own.map((version) => (
                  <li key={version.id} className="flex items-start gap-3">
                    {isDocumentMime(version.mime) ? (
                      <MediaThumb
                        url={null}
                        alt=""
                        document
                        className="size-16 shrink-0 rounded-lg"
                      />
                    ) : (
                      <ZoomableThumb
                        url={version.displayUrl ?? version.thumbUrl}
                        title={`Arte da linha ${line.lineNo}, versão ${version.number}`}
                        className="size-16 rounded-lg"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                        Versão {version.number}
                        <Badge
                          variant={version.state === ArtState.Approved ? "default" : "outline"}
                        >
                          {artStateLabels[version.state]}
                        </Badge>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Enviada em {formatDate(version.createdAt)}
                      </p>
                      {decisionText(version) ? (
                        <p className="text-foreground">{decisionText(version)}</p>
                      ) : null}
                      {version.message ? (
                        <p className="whitespace-pre-wrap break-words rounded-lg bg-muted p-2 text-foreground">
                          {version.message}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {line.stage === Stage.Approval && latest?.state === ArtState.Awaiting ? (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <Link2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                Aguardando o cliente decidir pela página do pedido.
              </p>
            ) : null}
            {line.stage === Stage.Creation && latest?.state === ArtState.Draft ? (
              <p className="text-sm text-muted-foreground">
                A versão {latest.number} ainda não foi enviada ao cliente.
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {canSend ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setUploadFor(line)}
                >
                  <Upload aria-hidden="true" />
                  {own.length === 0 ? "Enviar a arte" : "Enviar nova versão"}
                </Button>
              ) : null}
              {canAdvance && line.stage === Stage.Creation && latest?.state === ArtState.Draft ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={busyLine === line.id}
                  onClick={() => void askApproval(line)}
                >
                  <Send aria-hidden="true" />
                  Pedir aprovação ao cliente
                </Button>
              ) : null}
              {line.stage === Stage.Approval && latest?.state === ArtState.Awaiting ? (
                <Button type="button" size="sm" variant="outline" onClick={() => setSharing(true)}>
                  <Link2 aria-hidden="true" />
                  Compartilhar com o cliente
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}

      <ArtUploadDialog
        order={order}
        line={uploadFor}
        onClose={() => setUploadFor(null)}
        onUploaded={refresh}
      />
      <OrderPortalDialog orderId={order.id} open={sharing} onOpenChange={setSharing} />
    </section>
  );
}

function ArtUploadDialog({
  order,
  line,
  onClose,
  onUploaded,
}: {
  order: OrderDetail;
  line: OrderLine | null;
  onClose: () => void;
  onUploaded: () => Promise<unknown>;
}) {
  return (
    <Dialog open={line !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {line ? (
          <ArtUploadForm
            key={line.id}
            order={order}
            line={line}
            onClose={onClose}
            onUploaded={onUploaded}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ArtUploadForm({
  order,
  line,
  onClose,
  onUploaded,
}: {
  order: OrderDetail;
  line: OrderLine;
  onClose: () => void;
  onUploaded: () => Promise<unknown>;
}) {
  const upload = useOrderAttachmentUpload(order.id, "art");
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  // One file per version: choosing another replaces the one waiting.
  const choose = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    upload.clear();
    upload.add([file]);
  };
  const drop = useFileDrop({ onFiles: choose, disabled: busy });
  const item = upload.items[0];
  const resends = line.stage === Stage.Approval || line.stage === Stage.Production;

  async function send() {
    if (busy || item?.status !== "queued") return;
    setBusy(true);
    try {
      const done = await upload.start(line.id, "");
      if (done > 0) {
        toast.success(resends ? "Nova versão enviada ao cliente." : "Arte salva.");
        upload.clear();
        onClose();
        await onUploaded();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Palette className="size-5 text-muted-foreground" aria-hidden="true" />
          Arte da linha {line.lineNo}
        </DialogTitle>
        <DialogDescription>
          Imagem JPEG, PNG ou WebP até {formatBytes(MAX_FILE_BYTES)}, ou PDF até{" "}
          {formatBytes(MAX_DOCUMENT_BYTES)}. Cada envio é uma nova versão e as anteriores ficam
          guardadas.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {resends ? (
          <p
            role="status"
            className="flex items-start gap-2 rounded-xl border border-amarelo bg-amarelo/15 p-3 text-sm text-foreground"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Esta arte já foi enviada ao cliente. A nova versão precisa ser aprovada de novo e, até
              lá, a produção desta linha fica parada.
            </span>
          </p>
        ) : null}

        <div
          {...drop.handlers}
          className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center ${
            drop.active ? "border-primary bg-accent" : "border-border"
          }`}
        >
          <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-foreground">Arraste o arquivo para cá</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            Escolher arquivo
          </Button>
          <input
            ref={inputRef}
            type="file"
            hidden
            accept={MEDIA_MIME_TYPES.join(",")}
            onChange={(event) => {
              choose(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
        </div>

        {item ? (
          <p className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm">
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
                {item.status === "failed" ? item.error : formatBytes(item.file.size)}
              </span>
            </span>
          </p>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <ArrowLeft aria-hidden="true" />
          Voltar
        </Button>
        {item?.status === "failed" && !item.error?.startsWith("Formato") ? (
          <Button type="button" variant="outline" disabled={busy} onClick={upload.retryFailed}>
            Tentar de novo
          </Button>
        ) : null}
        <Button
          type="button"
          disabled={busy || item?.status !== "queued"}
          onClick={() => void send()}
        >
          <Upload aria-hidden="true" />
          {busy ? "Enviando…" : "Enviar versão"}
        </Button>
      </DialogFooter>
    </>
  );
}
