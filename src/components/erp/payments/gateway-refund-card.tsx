import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { MoneyField } from "@/components/shared/admin/form-fields";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  listGatewayRefundables,
  requestGatewayRefund,
} from "@/lib/erp/payments/gateway/refunds.functions";
import { centsText } from "@/lib/erp/payments/payment-lines";
import { gatewayRefundSchema } from "@/lib/erp/payments/schemas";
import {
  paymentMethodLabels,
  refundBlockLabels,
  refundStateLabels,
  type GatewayRefundableRow,
  type PaymentMethod,
} from "@/lib/erp/payments/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { PaymentRefundState } from "@/lib/shared/payments/records";
import { QueryKey } from "@/lib/shared/query-keys";

const LOAD_ERROR = "Não foi possível carregar os reembolsos do gateway.";
const AMOUNT_INVALID = "Indique um valor válido.";
const AMOUNT_ABOVE_MAX = "O valor passa do máximo que ainda dá para devolver.";
const NOT_COMPLETED = "O gateway não concluiu o reembolso. Nada foi devolvido.";
const DONE = "Reembolso enviado.";
const AMBIGUOUS =
  "Não deu para confirmar o envio. Tente de novo: a mesma solicitação não é repetida no gateway.";

export function GatewayRefundCard({
  receivableId,
  onDone,
}: {
  receivableId: string;
  onDone: () => void | Promise<void>;
}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<GatewayRefundableRow | null>(null);
  const [amount, setAmount] = useState("");
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const query = useQuery({
    queryKey: [QueryKey.PaymentRefundables, receivableId],
    queryFn: () => listGatewayRefundables({ data: { receivableId } }),
  });

  if (query.isError || (query.data && !query.data.ok)) {
    return <p className="text-xs text-destructive">{LOAD_ERROR}</p>;
  }
  const payments = query.data?.ok ? query.data.payments : [];
  const refunds = query.data?.ok ? query.data.refunds : [];
  if (payments.length === 0 && refunds.length === 0) return null;
  const canRefund = can(auth, Action.Payments.Refund);

  const open = (row: GatewayRefundableRow) => {
    setAmount(centsText(row.refundableCents));
    attempt.current = null;
    setTarget(row);
  };

  const submit = async (reason: string): Promise<string | null> => {
    if (!target) return null;
    const cents = parseEurosToCents(amount);
    if (!cents) return AMOUNT_INVALID;
    if (cents > target.refundableCents) return AMOUNT_ABOVE_MAX;
    const signature = `${target.paymentId}|${cents}|${reason}`;
    if (attempt.current?.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
    }
    const parsed = gatewayRefundSchema.safeParse({
      receivableId,
      originalPaymentId: target.paymentId,
      amountCents: cents,
      reason,
      idempotencyKey: attempt.current.key,
    });
    if (!parsed.success) return parsed.error.issues[0]?.message ?? AMOUNT_INVALID;
    let result: Awaited<ReturnType<typeof requestGatewayRefund>>;
    try {
      result = await requestGatewayRefund({ data: parsed.data });
    } catch {
      return AMBIGUOUS;
    }
    if (!result.ok) return result.message;
    const definite =
      result.state === PaymentRefundState.Failed || result.state === PaymentRefundState.Canceled;
    if (definite) {
      attempt.current = null;
      return result.notice ?? NOT_COMPLETED;
    }
    toast.success(result.notice ?? DONE);
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PaymentRefundables, receivableId] });
    await onDone();
    return null;
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Undo2 className="size-4 text-azul" aria-hidden="true" />
        Reembolso pelo gateway
      </h3>
      <ul className="space-y-2 text-sm">
        {payments.map((row) => (
          <li key={row.paymentId} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-foreground">
              {paymentMethodLabels[row.method as PaymentMethod] ?? row.method} ·{" "}
              {formatMoney(row.amountCents, row.currency)}
              <span className="block text-xs text-muted-foreground">
                {row.blocked
                  ? refundBlockLabels[row.blocked]
                  : `Ainda dá para devolver ${formatMoney(row.refundableCents, row.currency)}`}
              </span>
            </span>
            {canRefund && row.refundableCents > 0 ? (
              <Button type="button" size="sm" variant="outline" onClick={() => open(row)}>
                <Undo2 aria-hidden="true" />
                Reembolsar
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {refunds.length > 0 ? (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {refunds.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {formatMoney(item.amountCents, item.currency)} · {formatDateTime(item.createdAt)} ·{" "}
                {item.reason}
              </span>
              <Badge variant="outline">{refundStateLabels[item.state]}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <ReasonDialog
        open={target !== null}
        onOpenChange={(next) => !next && setTarget(null)}
        icon={Undo2}
        title="Reembolsar pelo gateway"
        description={`O valor volta ao cliente pelo mesmo meio do pagamento. Máximo: ${formatMoney(target?.refundableCents ?? 0, target?.currency)}.`}
        confirmLabel="Reembolsar"
        minLength={1}
        onSubmit={submit}
      >
        <MoneyField
          id="gateway-refund-amount"
          label="Valor"
          required
          value={amount}
          onValueChange={setAmount}
        />
      </ReasonDialog>
    </div>
  );
}
