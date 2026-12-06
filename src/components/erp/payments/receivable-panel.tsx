import { useRouter } from "@tanstack/react-router";
import { HandCoins, RotateCcw, Undo2, Wallet } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/shared/format";
import {
  installmentLabels,
  paymentKindLabels,
  paymentMethodLabels,
  receivableStatusLabels,
  type ReceivableDetail,
  PaymentKind,
} from "@/lib/erp/payments/types";
import { GatewayIndicatorCard } from "./gateway-indicator-card";
import { GatewayRefundCard } from "./gateway-refund-card";
import { RefundDialog, RegisterPaymentDialog, ReverseDialog } from "./payment-dialogs";
import { SectionCard } from "@/components/shared/admin/section-card";

export function ReceivablePanel({
  receivable,
  title,
}: {
  receivable: ReceivableDetail;
  title: string;
}) {
  const auth = useAuth();
  const router = useRouter();
  const [paying, setPaying] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [reversing, setReversing] = useState<string | null>(null);

  const refresh = () => router.invalidate();

  return (
    <SectionCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Wallet className="size-5 text-argila" aria-hidden="true" />
          Pagamentos
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{receivableStatusLabels[receivable.status]}</Badge>
          {receivable.overdue ? <Badge variant="destructive">Em atraso</Badge> : null}
        </div>
      </div>

      <dl className="grid gap-3 text-sm sm:grid-cols-4">
        <Figure
          label="Valor devido"
          value={formatMoney(receivable.dueCents, receivable.currency)}
        />
        <Figure
          label="Recebido"
          value={formatMoney(receivable.receivedCents, receivable.currency)}
        />
        <Figure
          label="Por receber"
          value={formatMoney(receivable.toCollectCents, receivable.currency)}
        />
        <Figure
          label="Por devolver"
          value={formatMoney(receivable.toRefundCents, receivable.currency)}
        />
      </dl>

      <GatewayIndicatorCard receivableId={receivable.id} />
      <GatewayRefundCard receivableId={receivable.id} onDone={refresh} />

      <div className="flex flex-wrap gap-2">
        {can(auth, Action.Payments.Register) && receivable.toCollectCents > 0 ? (
          <Button type="button" onClick={() => setPaying(true)}>
            <HandCoins aria-hidden="true" />
            Registrar pagamento
          </Button>
        ) : null}
        {can(auth, Action.Payments.Refund) && receivable.toRefundCents > 0 ? (
          <Button type="button" variant="outline" onClick={() => setRefunding(true)}>
            <Undo2 aria-hidden="true" />
            Registrar reembolso
          </Button>
        ) : null}
      </div>

      {receivable.installments.some((item) => item.amountCents > 0) ? (
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-foreground">Plano</h3>
          <ul className="space-y-1 text-sm">
            {receivable.installments
              .filter((item) => item.amountCents > 0)
              .map((item) => (
                <li key={item.id} className="flex flex-wrap justify-between gap-2">
                  <span className="text-foreground">
                    {installmentLabels[item.label]} · vence {formatDate(item.dueDate)}
                  </span>
                  <span className="text-muted-foreground">
                    {formatMoney(item.paidCents, receivable.currency)} de{" "}
                    {formatMoney(item.amountCents, receivable.currency)}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-1">
        <h3 className="text-sm font-medium text-foreground">Movimentos</h3>
        {receivable.movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há movimentos.</p>
        ) : (
          <ul className="space-y-2">
            {receivable.movements.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
              >
                <span
                  className={
                    item.reversed ? "text-muted-foreground line-through" : "text-foreground"
                  }
                >
                  {paymentKindLabels[item.kind]} · {paymentMethodLabels[item.method]} ·{" "}
                  {formatDate(item.effectiveDate)}
                  <span className="block text-xs text-muted-foreground">
                    {[item.reference, item.reason].filter(Boolean).join(" — ")}
                    {item.tenderedCents !== null && item.tenderedCents > item.amountCents
                      ? ` Entregue ${formatMoney(item.tenderedCents, receivable.currency)}, troco ${formatMoney(item.tenderedCents - item.amountCents, receivable.currency)}.`
                      : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-foreground">
                    {item.effectCents < 0 ? "−" : ""}
                    {formatMoney(item.amountCents, receivable.currency)}
                  </span>
                  {item.kind !== PaymentKind.Reversal &&
                  !item.reversed &&
                  can(auth, Action.Payments.Delete) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setReversing(item.id)}
                    >
                      <RotateCcw aria-hidden="true" />
                      Estornar
                    </Button>
                  ) : null}
                  {item.reversed ? <Badge variant="outline">Estornado</Badge> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <RegisterPaymentDialog
        open={paying}
        onOpenChange={setPaying}
        receivableId={receivable.id}
        toCollectCents={receivable.toCollectCents}
        currency={receivable.currency}
        title={title}
        onDone={refresh}
      />
      <RefundDialog
        open={refunding}
        onOpenChange={setRefunding}
        receivableId={receivable.id}
        toRefundCents={receivable.toRefundCents}
        currency={receivable.currency}
        onDone={refresh}
      />
      <ReverseDialog paymentId={reversing} onClose={() => setReversing(null)} onDone={refresh} />
    </SectionCard>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}
