import { useRouter } from "@tanstack/react-router";
import { HandCoins } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/shared/admin/auth-shell";
import { FormDialog } from "@/components/shared/admin/form-dialog";
import { SelectField } from "@/components/shared/admin/form-fields";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { payExpense } from "@/lib/erp/costs/costs.functions";
import { payExpenseSchema } from "@/lib/erp/costs/schemas";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { PaymentMethod, paymentMethodLabels } from "@/lib/erp/payments/types";
import { formatDate, formatMoney } from "@/lib/shared/format";

export type InstallmentToPay = {
  expenseId: string;
  installmentId: string;
  number: number;
  amountCents: number;
  dueOn: string;
};

const methodOptions = (Object.keys(paymentMethodLabels) as PaymentMethod[]).map((key) => ({
  value: key,
  label: paymentMethodLabels[key],
}));

export function InstallmentPayDialog({
  target,
  onClose,
}: {
  target: InstallmentToPay | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<PaymentMethod>(PaymentMethod.Transfer);
  const [paidOn, setPaidOn] = useState(todayLisbon());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  async function submit() {
    if (busy || !target) return;
    setError(null);
    const parsed = payExpenseSchema.safeParse({
      id: target.expenseId,
      kind: "payment",
      amountCents: target.amountCents,
      method,
      date: paidOn,
      idempotencyKey: attempt,
      installmentId: target.installmentId,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Verifique os valores.");
      return;
    }
    setBusy(true);
    const result = await payExpense({ data: parsed.data });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Parcela marcada como paga.");
    setAttempt(crypto.randomUUID());
    onClose();
    await router.invalidate();
  }

  return (
    <FormDialog
      open={target !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      icon={HandCoins}
      title={target ? `Pagar parcela ${target.number}` : "Pagar parcela"}
      description={
        target
          ? `${formatMoney(target.amountCents)} com vencimento em ${formatDate(target.dueOn)}.`
          : undefined
      }
      busy={busy}
      submitLabel="Marcar como paga"
      submitIcon={HandCoins}
      onSubmit={() => void submit()}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="installment-method"
          label="Meio"
          value={method}
          options={methodOptions}
          onValueChange={(value) => setMethod(value as PaymentMethod)}
        />
        <DatePickerField
          id="installment-paid-on"
          label="Data do pagamento"
          required
          value={paidOn}
          onChange={setPaidOn}
        />
      </div>
      <FormError message={error} />
    </FormDialog>
  );
}
