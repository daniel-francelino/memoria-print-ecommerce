import { createFileRoute } from "@tanstack/react-router";
import { CalendarClock, HandCoins } from "lucide-react";

import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ExpenseForm } from "@/components/erp/costs/expense-form";
import { ExpenseStatusActions } from "@/components/erp/costs/expense-status-actions";
import { ExpenseStatusBadge } from "@/components/erp/costs/expense-status-badge";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getExpense } from "@/lib/erp/costs/costs.functions";
import {
  costComponentLabels,
  expenseNatureLabels,
  settlementLabels,
  type ExpenseDetail,
  ExpenseStatus,
} from "@/lib/erp/costs/types";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { paymentMethodLabels } from "@/lib/erp/payments/types";

export const Route = createFileRoute("/admin/_app/(erp)/expenses/$expenseId")({
  head: adminHead("Despesa"),
  beforeLoad: ({ context }) => requireAction(context, "expenses.view"),
  loader: ({ params }) => getExpense({ data: { id: params.expenseId } }),
  pendingComponent: () => <PageSkeleton />,
  component: ExpensePage,
});

function ExpensePage() {
  const result = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Despesa indisponível"
        message={result.message}
        backTo="/admin/expenses"
        backLabel="Voltar às despesas"
      />
    );
  }

  const { expense } = result;
  const isDraft = expense.status === ExpenseStatus.Draft;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title={expense.description}
        description={`${formatDate(expense.occurredOn)} · ${expenseNatureLabels[expense.nature]}`}
        breadcrumbs={[
          { label: "Finanças" },
          { label: "Despesas", to: "/admin/expenses" },
          { label: expense.description },
        ]}
        actions={
          <>
            <ExpenseStatusBadge status={expense.status} />
            <ExpenseStatusActions expense={expense} />
          </>
        }
      />

      {isDraft ? (
        can(auth, "expenses.update") ? (
          <ExpenseForm expense={expense} />
        ) : (
          <p className="text-sm text-muted-foreground">Sem permissão para editar este rascunho.</p>
        )
      ) : (
        <ConfirmedExpense expense={expense} />
      )}
    </div>
  );
}

function ConfirmedExpense({ expense }: { expense: ExpenseDetail }) {
  return (
    <>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-5 text-sm">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Info label="Valor" value={formatMoney(expense.amountCents)} />
          <Info label="Pago ao fornecedor" value={formatMoney(expense.paidCents)} />
          <Info label="Liquidação" value={settlementLabels[expense.settlement]} />
          <Info label="Categoria" value={expense.categoryName ?? "—"} />
          <Info label="Fornecedor" value={expense.supplier ?? "—"} />
          <Info label="Referência" value={expense.reference ?? "—"} />
        </dl>
        {expense.voidReason ? (
          <p className="text-foreground">
            Anulada: {expense.voidReason}. A anulação não prova que o fornecedor devolveu o
            dinheiro: registre a devolução no cabeçalho, se existir.
          </p>
        ) : null}
      </section>

      <section className="space-y-2 rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
<CalendarClock className="size-5 text-muted-foreground" aria-hidden="true" />
Parcelas
</h2>
        <ul className="space-y-1 text-sm">
          {expense.allocations.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2">
              <span className="text-foreground">
                {expenseNatureLabels[item.nature]}
                {item.component ? ` · ${costComponentLabels[item.component]}` : ""}
                {item.orderNumber ? ` · ${item.orderNumber}` : ""}
                {item.targetLabel ? ` · ${item.targetLabel}` : ""}
              </span>
              <span className="text-muted-foreground">{formatMoney(item.amountCents)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
<HandCoins className="size-5 text-muted-foreground" aria-hidden="true" />
Pagamentos ao fornecedor
</h2>
        {expense.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há pagamentos.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {expense.payments.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2">
                <span className="text-foreground">
                  {item.kind === "payment" ? "Pagamento" : "Devolução do fornecedor"} ·{" "}
                  {paymentMethodLabels[item.method]} · {formatDate(item.paidOn)}
                  {item.reason ? ` — ${item.reason}` : ""}
                </span>
                <span className="text-muted-foreground">
                  {item.kind === "refund" ? "−" : ""}
                  {formatMoney(item.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}
