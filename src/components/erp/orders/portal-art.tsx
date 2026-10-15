import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, ExternalLink, MessageSquareMore, Palette } from "lucide-react";
import { useState } from "react";

import { Field } from "@/components/shared/admin/auth-shell";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Textarea } from "@/components/shared/ui/textarea";
import { isDocumentMime } from "@/lib/shared/media/limits";
import { formatDate, formatDateTime } from "@/lib/shared/format";
import {
  ArtState,
  portalArtFailure,
  type PortalArtAnswer,
  type PortalArtLine,
  type PortalArtVersion,
} from "@/lib/erp/orders/art-types";
import { decidePortalArt, openPortalArt } from "@/lib/erp/orders/art.functions";
import { readCustomerName, saveCustomerName } from "@/lib/erp/orders/chat-name";

type Decision = {
  line: PortalArtLine;
  version: PortalArtVersion;
  kind: "approved" | "adjustments";
};

/**
 * The art of the lines on the tracking page: the version to decide on is the highlight, with the
 * picture large; once decided it only informs, and earlier versions stay one click away.
 */
export function PortalArtBlock({
  token,
  defaultName,
}: {
  token: string;
  /** First name of the customer, to fill the name of the answer. */
  defaultName: string;
}) {
  const queryClient = useQueryClient();
  const key = ["order-art", token];
  const [deciding, setDeciding] = useState<Decision | null>(null);

  const query = useQuery({
    queryKey: key,
    queryFn: () => openPortalArt({ data: { token } }),
    // The links to the pictures last 5 minutes: ask again before they run out.
    refetchInterval: 4 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const lines = query.data?.state === "ok" ? query.data.lines : [];
  if (lines.length === 0) return null;

  const pending = lines.some((line) => line.pending && line.open);

  return (
    <section
      aria-label="Arte"
      className={`space-y-4 rounded-2xl border bg-card p-5 ${pending ? "border-primary" : "border-border"}`}
    >
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <Palette className="size-5 text-muted-foreground" aria-hidden="true" />
          {pending ? "Precisa de você: confira a arte" : "Arte"}
        </h2>
        {pending ? (
          <p className="text-sm text-muted-foreground">
            Veja com calma. Se estiver como você imagina, aprove; se quiser mudar algo, peça
            ajustes.
          </p>
        ) : null}
      </div>

      {lines.map((line) => (
        <ArtLine key={line.itemId} line={line} onDecide={(decision) => setDeciding(decision)} />
      ))}

      <DecisionDialog
        token={token}
        decision={deciding}
        defaultName={defaultName}
        onClose={() => setDeciding(null)}
        onDone={async () => {
          await queryClient.invalidateQueries({ queryKey: key });
          await queryClient.invalidateQueries({ queryKey: ["order-portal", token] });
          await queryClient.invalidateQueries({ queryKey: ["order-chat", token] });
        }}
      />
    </section>
  );
}

function ArtLine({
  line,
  onDecide,
}: {
  line: PortalArtLine;
  onDecide: (decision: Decision) => void;
}) {
  const latest = line.versions[0];
  if (!latest) return null;
  const earlier = line.versions.slice(1);
  const awaiting = line.pending && line.open && latest.state === ArtState.Awaiting;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-3">
      <p className="text-sm font-medium text-foreground">
        {line.name} · {line.description}
      </p>

      <div className="space-y-2">
        {isDocumentMime(latest.mime) ? (
          <div className="flex items-center gap-3">
            <MediaThumb url={null} alt="" document className="size-20 shrink-0 rounded-lg" />
            {latest.fileUrl ? (
              <Button asChild variant="outline" size="sm">
                <a href={latest.fileUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden="true" />
                  Abrir a arte (PDF)
                </a>
              </Button>
            ) : null}
          </div>
        ) : (
          <ZoomableThumb
            url={latest.displayUrl ?? latest.thumbUrl}
            title={`Arte de ${line.name}, versão ${latest.number}`}
            className="max-h-96 w-full rounded-xl"
            buttonClassName="w-full"
          />
        )}
        <p className="text-xs text-muted-foreground">
          Versão {latest.number} · enviada em {formatDate(latest.createdAt)}
        </p>
      </div>

      {latest.state === ArtState.Approved ? (
        <p className="flex items-start gap-2 text-sm text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {latest.source === "team" ? "Arte aprovada" : `Arte aprovada por ${latest.decidedBy}`}{" "}
            em {formatDateTime(latest.decidedAt ?? latest.createdAt)}. Já estamos produzindo.
          </span>
        </p>
      ) : null}
      {latest.state === ArtState.AdjustmentsRequested ? (
        <p className="flex items-start gap-2 text-sm text-foreground">
          <MessageSquareMore className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Recebemos o seu pedido de ajustes. Vamos enviar uma nova versão para você conferir.
          </span>
        </p>
      ) : null}

      {awaiting ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => onDecide({ line, version: latest, kind: "approved" })}
          >
            <CheckCircle2 aria-hidden="true" />
            Aprovar esta arte
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onDecide({ line, version: latest, kind: "adjustments" })}
          >
            <MessageSquareMore aria-hidden="true" />
            Pedir ajustes
          </Button>
        </div>
      ) : null}

      {earlier.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Versões anteriores ({earlier.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {earlier.map((version) => (
              <li key={version.id} className="flex items-center gap-3">
                {isDocumentMime(version.mime) ? (
                  version.fileUrl ? (
                    <a
                      href={version.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex size-14 shrink-0 items-center justify-center"
                      aria-label={`Abrir a versão ${version.number} (PDF)`}
                    >
                      <MediaThumb url={null} alt="" document className="size-14 rounded-lg" />
                    </a>
                  ) : (
                    <MediaThumb
                      url={null}
                      alt=""
                      document
                      className="size-14 shrink-0 rounded-lg"
                    />
                  )
                ) : (
                  <ZoomableThumb
                    url={version.displayUrl ?? version.thumbUrl}
                    title={`Arte de ${line.name}, versão ${version.number}`}
                    className="size-14 rounded-lg"
                  />
                )}
                <span className="text-muted-foreground">
                  Versão {version.number} · {formatDate(version.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function DecisionDialog({
  token,
  decision,
  defaultName,
  onClose,
  onDone,
}: {
  token: string;
  decision: Decision | null;
  defaultName: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  return (
    <Dialog open={decision !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {decision ? (
          <DecisionForm
            key={`${decision.version.id}-${decision.kind}`}
            token={token}
            decision={decision}
            defaultName={defaultName}
            onClose={onClose}
            onDone={onDone}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DecisionForm({
  token,
  decision,
  defaultName,
  onClose,
  onDone,
}: {
  token: string;
  decision: Decision;
  defaultName: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [name, setName] = useState(() => readCustomerName() || defaultName);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; message?: string; form?: string }>({});
  const approving = decision.kind === "approved";

  async function submit() {
    if (busy) return;
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Conte como podemos te chamar.";
    if (!approving && !message.trim()) next.message = "Conte o que você gostaria de ajustar.";
    setErrors(next);
    if (next.name || next.message) return;

    setBusy(true);
    let answer: PortalArtAnswer | null;
    try {
      answer = await decidePortalArt({
        data: {
          token,
          itemId: decision.line.itemId,
          versionId: decision.version.id,
          kind: decision.kind,
          name,
          ...(approving ? {} : { message }),
        },
      });
    } catch {
      answer = null;
    }
    setBusy(false);

    if (answer?.state === "ok") {
      saveCustomerName(name.trim());
      onClose();
      await onDone();
      return;
    }
    setErrors({
      form: answer
        ? portalArtFailure[answer.state as keyof typeof portalArtFailure]
        : "Não foi possível enviar. Verifique sua conexão e tente de novo.",
    });
    // The page may be behind: refresh it so it shows what really happened.
    if (answer && answer.state !== "invalid" && answer.state !== "name_required") await onDone();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{approving ? "Aprovar a arte" : "Pedir ajustes na arte"}</DialogTitle>
        <DialogDescription>
          {approving
            ? `Você aprova a versão ${decision.version.number} de ${decision.line.name}. Depois da aprovação, a produção começa.`
            : "Conte o que você gostaria de mudar. A mensagem vai para a conversa e a equipe envia uma nova versão."}
        </DialogDescription>
      </DialogHeader>
      <form
        id="art-decision-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          id="art-name"
          label="Seu nome"
          maxLength={60}
          autoComplete="name"
          error={errors.name}
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
        {approving ? null : (
          <div className="space-y-1.5">
            <label htmlFor="art-message" className="text-sm font-medium text-foreground">
              O que você gostaria de ajustar?
            </label>
            <Textarea
              id="art-message"
              rows={4}
              maxLength={2000}
              value={message}
              disabled={busy}
              aria-invalid={errors.message ? true : undefined}
              onChange={(event) => setMessage(event.target.value)}
            />
            {errors.message ? <p className="text-xs text-destructive">{errors.message}</p> : null}
          </div>
        )}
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
        <Button type="submit" form="art-decision-form" disabled={busy}>
          {busy ? "Enviando…" : approving ? "Aprovar esta arte" : "Enviar pedido de ajustes"}
        </Button>
      </DialogFooter>
    </>
  );
}
