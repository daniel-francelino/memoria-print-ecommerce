import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, FileText, MessageSquareMore } from "lucide-react";
import { useState } from "react";

import { Field } from "@/components/shared/admin/auth-shell";
import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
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
import { whatsappUrl } from "@/lib/shared/contact";
import { formatDate, formatDateTime, formatMoney } from "@/lib/shared/format";
import { readCustomerName, saveCustomerName } from "@/lib/erp/orders/chat-name";
import { openPortalQuote, respondPortalQuote } from "@/lib/erp/orders/quotes.functions";
import {
  portalQuoteFailure,
  QuoteStatus,
  type PortalQuote,
  type PortalQuoteAnswer,
} from "@/lib/erp/orders/quote-types";
import { portalDeliveryLabels } from "@/lib/erp/orders/portal-types";

/**
 * The quote on the tracking page. A decision still open (accept or ask for changes) is the
 * highlight of the page; once answered it only informs.
 */
export function PortalQuoteBlock({
  token,
  number,
  defaultName,
}: {
  token: string;
  number: string;
  /** First name of the customer, to fill the name of the answer. */
  defaultName: string;
}) {
  const queryClient = useQueryClient();
  const key = ["order-quote", token];
  const [deciding, setDeciding] = useState<"accepted" | "adjustments" | null>(null);

  const query = useQuery({
    queryKey: key,
    queryFn: () => openPortalQuote({ data: { token } }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const quote = query.data?.state === "ok" ? query.data.quote : null;
  if (!quote) return null;

  const pending = quote.status === QuoteStatus.Sent && quote.open;
  const expired = quote.status === QuoteStatus.Expired && quote.open;

  return (
    <section
      aria-label="Orçamento"
      className={`space-y-4 rounded-2xl border bg-card p-5 ${pending ? "border-primary" : "border-border"}`}
    >
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
          <FileText className="size-5 text-muted-foreground" aria-hidden="true" />
          {pending ? "Precisa de você: confira o orçamento" : "Orçamento"}
        </h2>
        {pending ? (
          <p className="text-sm text-muted-foreground">
            Veja os itens e os valores. Se estiver tudo certo, aceite; se quiser mudar algo, peça
            ajustes.
          </p>
        ) : null}
      </div>

      {quote.status === QuoteStatus.Accepted && quote.response ? (
        <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Orçamento aceito por {quote.response.name} em {formatDateTime(quote.response.at)}.
            Obrigada! A equipe vai confirmar o seu pedido em breve.
          </span>
        </p>
      ) : null}
      {quote.status === QuoteStatus.AdjustmentsRequested ? (
        <p className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm text-foreground">
          <MessageSquareMore className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Recebemos o seu pedido de ajustes. Vamos responder na conversa abaixo e enviar um novo
            orçamento.
          </span>
        </p>
      ) : null}
      {expired ? (
        <p className="rounded-xl bg-muted p-3 text-sm text-foreground">
          Este orçamento venceu em {formatDate(quote.validUntil)}. Fale com a gente para receber um
          novo.
        </p>
      ) : null}

      <QuoteSummary quote={quote} />

      {pending ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setDeciding("accepted")}>
            <CheckCircle2 aria-hidden="true" />
            Aceitar orçamento
          </Button>
          <Button type="button" variant="outline" onClick={() => setDeciding("adjustments")}>
            <MessageSquareMore aria-hidden="true" />
            Pedir ajustes
          </Button>
        </div>
      ) : null}
      {expired ? (
        <Button asChild variant="outline">
          <a
            href={whatsappUrl(`Olá! O orçamento da encomenda ${number} venceu.`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsAppIcon className="size-4" />
            Falar com a gente
          </a>
        </Button>
      ) : null}

      <DecisionDialog
        token={token}
        quote={quote}
        kind={deciding}
        defaultName={defaultName}
        onClose={() => setDeciding(null)}
        onDone={async () => {
          await queryClient.invalidateQueries({ queryKey: key });
          await queryClient.invalidateQueries({ queryKey: ["order-chat", token] });
        }}
      />
    </section>
  );
}

function QuoteSummary({ quote }: { quote: PortalQuote }) {
  const { snapshot } = quote;
  return (
    <div className="space-y-3 text-sm">
      <ul className="space-y-2">
        {snapshot.lines.map((line) => (
          <li
            key={line.lineNo}
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border bg-background p-3"
          >
            <span className="min-w-0 text-foreground">
              {line.quantity}× {line.name} · {line.description}
              {line.discountCents > 0 ? (
                <span className="block text-xs text-muted-foreground">
                  Desconto de {formatMoney(line.discountCents)}
                </span>
              ) : null}
            </span>
            <span className="text-foreground">{formatMoney(line.totalCents)}</span>
          </li>
        ))}
      </ul>

      <dl className="space-y-1">
        <Row label="Total" value={formatMoney(snapshot.totalCents)} strong />
        {snapshot.depositCents > 0 ? (
          <Row label="Sinal combinado" value={formatMoney(snapshot.depositCents)} />
        ) : null}
        <Row label="Prazo" value={snapshot.dueDate ? formatDate(snapshot.dueDate) : "a combinar"} />
        <Row label="Entrega" value={portalDeliveryLabels[snapshot.deliveryMethod]} />
        <Row label="Válido até" value={formatDate(quote.validUntil)} />
      </dl>

      {quote.paymentNotes ? (
        <div className="space-y-1 rounded-xl bg-muted p-3">
          <p className="font-medium text-foreground">Como pagar</p>
          <p className="whitespace-pre-wrap break-words text-foreground">{quote.paymentNotes}</p>
        </div>
      ) : null}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={strong ? "font-medium text-foreground" : "text-foreground"}>{value}</dd>
    </div>
  );
}

function DecisionDialog({
  token,
  quote,
  kind,
  defaultName,
  onClose,
  onDone,
}: {
  token: string;
  quote: PortalQuote;
  defaultName: string;
  kind: "accepted" | "adjustments" | null;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  return (
    <Dialog open={kind !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {kind ? (
          <DecisionForm
            key={kind}
            token={token}
            quote={quote}
            kind={kind}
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
  quote,
  kind,
  defaultName,
  onClose,
  onDone,
}: {
  token: string;
  quote: PortalQuote;
  defaultName: string;
  kind: "accepted" | "adjustments";
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const [name, setName] = useState(() => readCustomerName() || defaultName);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; message?: string; form?: string }>({});
  const accepting = kind === "accepted";

  async function submit() {
    if (busy) return;
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Conte como podemos te chamar.";
    if (!accepting && !message.trim()) next.message = "Conte o que você gostaria de ajustar.";
    setErrors(next);
    if (next.name || next.message) return;

    setBusy(true);
    let answer: PortalQuoteAnswer | null;
    try {
      answer = await respondPortalQuote({
        data: {
          token,
          quoteId: quote.id,
          kind,
          name,
          ...(accepting ? {} : { message }),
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
        ? portalQuoteFailure[answer.state as keyof typeof portalQuoteFailure]
        : "Não foi possível enviar. Verifique sua conexão e tente de novo.",
    });
    // The page may be behind: refresh it so it shows what really happened.
    if (answer && answer.state !== "invalid" && answer.state !== "name_required") await onDone();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{accepting ? "Aceitar o orçamento" : "Pedir ajustes"}</DialogTitle>
        <DialogDescription>
          {accepting
            ? `Você aceita a versão ${quote.version}, no valor de ${formatMoney(quote.snapshot.totalCents)}. A equipe confirma o pedido e combina o sinal com você.`
            : "Conte o que você gostaria de mudar. A mensagem vai para a conversa e a equipe responde por lá."}
        </DialogDescription>
      </DialogHeader>
      <form
        id="quote-decision-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          id="quote-name"
          label="Seu nome"
          maxLength={60}
          autoComplete="name"
          error={errors.name}
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
        {accepting ? null : (
          <div className="space-y-1.5">
            <label htmlFor="quote-message" className="text-sm font-medium text-foreground">
              O que você gostaria de ajustar?
            </label>
            <Textarea
              id="quote-message"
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
        <Button type="submit" form="quote-decision-form" disabled={busy}>
          {busy ? "Enviando…" : accepting ? "Aceitar orçamento" : "Enviar pedido de ajustes"}
        </Button>
      </DialogFooter>
    </>
  );
}
