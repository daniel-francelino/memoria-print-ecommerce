import { CalendarClock, CircleAlert, CircleCheck, CircleDashed, HandCoins } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { MoneyField, SelectField } from "@/components/shared/admin/form-fields";
import { StatusBadge } from "@/components/shared/admin/status-badge";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import { InstallmentPayDialog, type InstallmentToPay } from "./expense-installment-pay-dialog";
import {
  MAX_INSTALLMENTS,
  splitInstallments,
  type InstallmentDraft,
} from "@/lib/erp/costs/installments";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { formatDate, formatMoney, parseEurosToCents, plural } from "@/lib/shared/format";

const countOptions = [
  { value: "0", label: "Sem parcelamento" },
  ...Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, index) => ({
    value: String(index + 2),
    label: `${index + 2} parcelas`,
  })),
];

export function ExpenseInstallmentsSection({
  expenseId,
  installments,
  onChange,
  totalCents,
  firstDue,
  canPay,
  unsaved,
}: {
  expenseId: string | undefined;
  installments: InstallmentDraft[];
  onChange: (next: InstallmentDraft[]) => void;
  totalCents: number | null | undefined;
  firstDue: string;
  canPay: boolean;
  unsaved: boolean;
}) {
  const [paying, setPaying] = useState<InstallmentToPay | null>(null);
  const today = todayLisbon();
  const anyPaid = installments.some((item) => item.paidOn !== null);
  const sum = installments.reduce((acc, item) => {
    const cents = parseEurosToCents(item.amount);
    return acc + (typeof cents === "number" ? cents : 0);
  }, 0);

  const patch = (key: string, change: Partial<InstallmentDraft>) =>
    onChange(installments.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const changeCount = (value: string) => {
    const count = Number(value);
    if (count === 0) {
      onChange([]);
      return;
    }
    if (typeof totalCents === "number") onChange(splitInstallments(totalCents, count, firstDue));
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          id="expense-installments-count"
          label="Pagamento"
          value={String(installments.length)}
          options={countOptions}
          disabled={anyPaid || typeof totalCents !== "number"}
          onValueChange={changeCount}
        />
      </div>

      {installments.length > 0 ? (
        <>
          <div className="space-y-3">
            {installments.map((item, index) => {
              const paid = item.paidOn !== null;
              const cents = parseEurosToCents(item.amount);
              return (
                <div
                  key={item.key}
                  className="grid items-end gap-4 rounded-xl border border-border bg-background p-4 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <MoneyField
                    id={`installment-amount-${item.key}`}
                    label={`Parcela ${index + 1} — valor`}
                    value={item.amount}
                    disabled={paid}
                    onValueChange={(amount) => patch(item.key, { amount })}
                  />
                  <DatePickerField
                    id={`installment-due-${item.key}`}
                    label="Vencimento"
                    required
                    value={item.dueOn}
                    disabled={paid}
                    onChange={(dueOn) => patch(item.key, { dueOn })}
                  />
                  <div className="flex min-h-11 items-center md:min-h-10">
                    {paid && item.paidOn ? (
                      <StatusBadge tone="success" icon={CircleCheck}>
                        Paga em {formatDate(item.paidOn)}
                      </StatusBadge>
                    ) : item.id && expenseId ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {item.dueOn < today ? (
                          <StatusBadge tone="negative" icon={CircleAlert}>
                            Vencida
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="warning" icon={CircleDashed}>
                            Por pagar
                          </StatusBadge>
                        )}
                        {canPay && typeof cents === "number" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={unsaved}
                            title={
                              unsaved
                                ? "Salve as alterações antes de registrar o pagamento."
                                : undefined
                            }
                            onClick={() =>
                              setPaying({
                                expenseId,
                                installmentId: item.id as string,
                                number: index + 1,
                                amountCents: cents,
                                dueOn: item.dueOn,
                              })
                            }
                          >
                            <HandCoins aria-hidden="true" />
                            Marcar como paga
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
          <p
            className={
              sum === totalCents ? "text-sm text-muted-foreground" : "text-sm text-destructive"
            }
            aria-live="polite"
          >
            {plural(installments.length, "parcela", "parcelas")}: {formatMoney(sum)} de{" "}
            {typeof totalCents === "number" ? formatMoney(totalCents) : "—"}
          </p>
        </>
      ) : (
        <EmptyState
          icon={CalendarClock}
          title="Pagamento em uma vez só"
          description={
            typeof totalCents === "number"
              ? "O fornecedor é pago de uma vez, no vencimento acima. Para dividir, escolha o número de parcelas e ajuste os vencimentos."
              : "Informe o valor da despesa para poder dividir o pagamento em parcelas com vencimentos próprios."
          }
        />
      )}

      <InstallmentPayDialog target={paying} onClose={() => setPaying(null)} />
    </div>
  );
}
