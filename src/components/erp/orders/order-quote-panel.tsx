import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileText, Send, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { NumberField, TextAreaField } from "@/components/shared/admin/form-fields";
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
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/shared/format";
import { listOrderQuotes, sendOrderQuote } from "@/lib/erp/orders/quotes.functions";
import {
  QUOTE_DEFAULT_DAYS,
  QuoteStatus,
  quoteStatusLabels,
  type OrderQuote,
} from "@/lib/erp/orders/quote-types";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";

/** What the customer answered, in one line for the team. */
const responseText = (quote: OrderQuote) => {
  const response = quote.response;
  if (!response) return null;
  return response.kind === "accepted"
    ? `Aceito por ${response.name} em ${formatDateTime(response.at)}.`
    : `${response.name} pediu ajustes em ${formatDateTime(response.at)}.`;
};

/** The quote of the order: the versions sent to the customer and what they answered. */
export function OrderQuotePanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const key = ["order-quotes", order.id];
  const draft = order.status === OrderStatus.Draft;
  const allowed = can(auth, "orders.share");

  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);

  const query = useQuery({
    queryKey: key,
    queryFn: () => listOrderQuotes({ data: { orderId: order.id } }),
    enabled: allowed,
    refetchOnWindowFocus: true,
  });
  if (!allowed) return null;

  const result = query.data?.ok ? query.data : null;
  const quotes = result?.quotes ?? [];
  const current = quotes.find((quote) => quote.status !== QuoteStatus.Superseded);
  const stale = !!result?.changedSinceSent && draft;

  // Nothing to show for an order that never had a quote and can no longer get one.
  if (!draft && !query.isLoading && quotes.length === 0) return null;

  return (
    <SectionCard className="space-y-3"
      aria-label="Orçamento">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <FileText className="size-5 text-muted-foreground" aria-hidden="true" />
          Orçamento
          {current ? (
            <Badge variant={current.status === QuoteStatus.Accepted ? "default" : "outline"}>
              {quoteStatusLabels[current.status]}
            </Badge>
          ) : null}
        </h2>
        {draft ? (
          <Button type="button" size="sm" onClick={() => setSending(true)}>
            <Send aria-hidden="true" />
            {quotes.length === 0 ? "Enviar orçamento" : "Enviar nova versão"}
          </Button>
        ) : null}
      </div>

      {stale && current ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amarelo bg-amarelo/15 p-3 text-sm text-foreground"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            O rascunho mudou depois do envio: o cliente ainda vê a versão {current.version}. Envie
            uma nova versão para ele ver as alterações
            {current.status === QuoteStatus.Accepted ? " e aceitar de novo" : ""}.
          </span>
        </p>
      ) : null}

      {query.isLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : query.data && !query.data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {query.data.message}
        </p>
      ) : quotes.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Nenhum orçamento enviado"
          description="Quando o rascunho estiver pronto, envie o orçamento: o cliente confere os itens e os valores pela página do pedido e aceita ou pede ajustes."
        />
      ) : (
        <ul className="space-y-2">
          {quotes.map((quote) => (
            <li
              key={quote.id}
              className="space-y-1 rounded-xl border border-border bg-background p-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">
                  Versão {quote.version} · {formatMoney(quote.snapshot.totalCents)}
                </p>
                <Badge variant="outline">{quoteStatusLabels[quote.status]}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Enviado em {formatDateTime(quote.sentAt)} · válido até{" "}
                {formatDate(quote.validUntil)}
              </p>
              {responseText(quote) ? (
                <p className="text-foreground">{responseText(quote)}</p>
              ) : null}
              {quote.response?.kind === "adjustments" && quote.response.message ? (
                <p className="whitespace-pre-wrap break-words rounded-lg bg-muted p-2 text-foreground">
                  {quote.response.message}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <SendDialog
        order={order}
        open={sending}
        onClose={() => setSending(false)}
        onSent={async () => {
          await queryClient.invalidateQueries({ queryKey: key });
          await queryClient.invalidateQueries({ queryKey: ["order-chat", order.id] });
          await queryClient.invalidateQueries({ queryKey: ["order-portal-link", order.id] });
          setSharing(true);
        }}
      />
      <OrderPortalDialog orderId={order.id} open={sharing} onOpenChange={setSharing} />
    </SectionCard>
  );
}

function SendDialog({
  order,
  open,
  onClose,
  onSent,
}: {
  order: OrderDetail;
  open: boolean;
  onClose: () => void;
  onSent: () => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {open ? <SendForm order={order} onClose={onClose} onSent={onSent} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function SendForm({
  order,
  onClose,
  onSent,
}: {
  order: OrderDetail;
  onClose: () => void;
  onSent: () => Promise<unknown>;
}) {
  const [days, setDays] = useState(String(QUOTE_DEFAULT_DAYS));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string | undefined>();

  async function send() {
    if (busy) return;
    const validDays = Number(days);
    if (!Number.isInteger(validDays) || validDays < 1 || validDays > 60) {
      setDaysError("Use de 1 a 60 dias.");
      return;
    }
    setDaysError(undefined);
    setError(null);
    setBusy(true);
    try {
      const result = await sendOrderQuote({
        data: { orderId: order.id, validDays, ...(notes.trim() ? { paymentNotes: notes } : {}) },
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success(`Orçamento enviado (versão ${result.version}). Copie o link para o cliente.`);
      onClose();
      await onSent();
    } catch {
      setError("Não foi possível enviar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Send className="size-5 text-muted-foreground" aria-hidden="true" />
          Enviar orçamento
        </DialogTitle>
        <DialogDescription>
          O cliente vê uma cópia do rascunho como está agora: itens, valores, sinal e prazo.
          Mudanças feitas depois só chegam a ele numa nova versão.
        </DialogDescription>
      </DialogHeader>
      <form
        id="quote-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <NumberField
          id="quote-days"
          label="Validade (dias)"
          tip={{
            label: "Sobre a validade",
            content:
              "Depois desse prazo o cliente não consegue mais aceitar este orçamento e a página pede para falar com a equipe.",
          }}
          value={days}
          error={daysError}
          disabled={busy}
          className="w-28"
          onValueChange={(value) => setDays(value.replace(/\D/g, ""))}
        />
        <TextAreaField
          id="quote-notes"
          label="Como pagar"
          tip={{
            label: "Sobre as instruções de pagamento",
            content:
              "Opcional. Aparece no orçamento, por exemplo a chave Pix ou os dados da transferência.",
          }}
          value={notes}
          maxLength={500}
          rows={3}
          disabled={busy}
          onValueChange={setNotes}
        />
        {error ? (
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
        <Button type="submit" form="quote-form" loading={busy} loadingLabel="Enviando…">
          <Send aria-hidden="true" />
          Enviar orçamento
        </Button>
      </DialogFooter>
    </>
  );
}
