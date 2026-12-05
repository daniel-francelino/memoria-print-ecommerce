import { createFileRoute } from "@tanstack/react-router";
import {
  CalendarClock,
  CircleDollarSign,
  FileText,
  HandCoins,
  Scale,
  Store,
  Tag,
} from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ExpenseForm } from "@/components/erp/costs/expense-form";
import { ExpenseStatusActions } from "@/components/erp/costs/expense-status-actions";
import { ExpenseStatusBadge } from "@/components/erp/costs/expense-status-badge";
import { Action, can } from "@/lib/shared/auth/actions";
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
import { SectionCard } from "@/components/shared/admin/section-card";
import { DetailRow } from "@/components/shared/admin/detail-row";

export const Route = createFileRoute("/admin/_app/(erp)/expenses/$expenseId")({
  head: adminHead("Despesa"),
  beforeLoad: ({ context }) => requireAction(context, Action.Expenses.View),
  loader: ({ params }) => getExpense({ data: { id: params.expenseId } }),
  pendingComponent: () => <PageSkeleton />,
  component: ExpensePage,
});

const formKey = (expense: ExpenseDetail) =>
  expense.installments.map((item) => `${item.id}:${item.paymentId ?? ""}`).join("|");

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
        can(auth, Action.Expenses.Update) ? (
          <ExpenseForm key={formKey(expense)} expense={expense} />
        ) : (
          <p className="text-sm text-muted-foreground">Sem permissão para editar este rascunho.</p>
        )
      ) : (
        <ConfirmedExpense
          expense={expense}
          editable={expense.status === ExpenseStatus.Confirmed && can(auth, Action.Expenses.Update)}
        />
      )}
    </div>
  );
}

function ConfirmedExpense({ expense, editable }: { expense: ExpenseDetail; editable: boolean }) {
  return (
    <>
      <SectionCard className="space-y-3 text-sm">
        <dl className="grid gap-3 sm:grid-cols-3">
          <DetailRow
            layout="stacked"
            icon={CircleDollarSign}
            label="Valor"
            value={formatMoney(expense.amountCents)}
          />
          <DetailRow
            layout="stacked"
            icon={HandCoins}
            label="Pago ao fornecedor"
            value={formatMoney(expense.paidCents)}
          />
          <DetailRow
            layout="stacked"
            icon={Scale}
            label="Liquidação"
            value={settlementLabels[expense.settlement]}
          />
          <DetailRow
            layout="stacked"
            icon={Tag}
            label="Categoria"
            value={expense.categoryName ?? "—"}
          />
          <DetailRow
            layout="stacked"
            icon={Store}
            label="Fornecedor"
            value={expense.supplier ?? "—"}
          />
          <DetailRow
            layout="stacked"
            icon={FileText}
            label="Referência"
            value={expense.reference ?? "—"}
          />
        </dl>
        {expense.voidReason ? (
          <p className="text-foreground">
            Anulada: {expense.voidReason}. A anulação não prova que o fornecedor devolveu o
            dinheiro: registre a devolução no cabeçalho, se existir.
          </p>
        ) : null}
      </SectionCard>

      {editable ? (
        <ExpenseForm key={formKey(expense)} expense={expense} />
      ) : (
        <>
          <SectionCard title="Destinos" icon={CalendarClock} className="space-y-2">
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
          </SectionCard>
          {expense.installments.length > 0 ? (
            <SectionCard title="Parcelas de pagamento" icon={CalendarClock} className="space-y-2">
              <ul className="space-y-1 text-sm">
                {expense.installments.map((item) => (
                  <li key={item.id} className="flex flex-wrap justify-between gap-2">
                    <span className="text-foreground">
                      Parcela {item.number} · vence em {formatDate(item.dueOn)}
                      {item.paidOn ? ` · paga em ${formatDate(item.paidOn)}` : ""}
                    </span>
                    <span className="text-muted-foreground">{formatMoney(item.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          ) : null}
        </>
      )}

      <SectionCard title="Pagamentos ao fornecedor" icon={HandCoins} className="space-y-3">
        {expense.payments.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title="Nenhum pagamento registrado"
            description="Quando pagar o fornecedor, use «Registrar pagamento» no topo da página para acompanhar quanto falta liquidar."
          />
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
      </SectionCard>
    </>
  );
}
