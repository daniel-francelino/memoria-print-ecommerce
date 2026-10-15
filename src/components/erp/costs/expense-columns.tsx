import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { ExpenseStatusBadge, SettlementBadge } from "@/components/erp/costs/expense-status-badge";
import { expenseNatureLabels, type Expense, ExpenseStatus } from "@/lib/erp/costs/types";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { ALL } from "@/lib/shared/enums";

export const EXPENSE_PAGE_SIZE = 10;

export type ExpenseTab = ExpenseStatus | "all";

export const expenseTabs: { value: ExpenseTab; label: string }[] = [
  { value: ExpenseStatus.Confirmed, label: "Confirmadas" },
  { value: ExpenseStatus.Draft, label: "Rascunhos" },
  { value: ExpenseStatus.Voided, label: "Anuladas" },
  { value: ALL, label: "Todas" },
];

/** Why an expense cannot be deleted, or `null` when it can: only drafts go, the rest is voided. */
export const expenseDeleteBlock = (expense: Pick<Expense, "status">) =>
  expense.status === ExpenseStatus.Draft
    ? null
    : "Só se excluem rascunhos. Anule uma despesa confirmada na sua ficha.";

export const expenseColumns: DataTableColumn<Expense>[] = [
  {
    id: "description",
    label: "Despesa",
    cell: (expense) => (
      <RecordCell
        subtitle={[expenseNatureLabels[expense.nature], expense.categoryName, expense.supplier]
          .filter(Boolean)
          .join(" · ")}
        truncateSubtitle
      >
        <Link to="/admin/expenses/$expenseId" params={{ expenseId: expense.id }}>
          {expense.description}
        </Link>
      </RecordCell>
    ),
  },
  { id: "date", label: "Data", cell: (expense) => formatDate(expense.occurredOn) },
  {
    id: "status",
    label: "Estado",
    cell: (expense) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <ExpenseStatusBadge status={expense.status} />
        {expense.status === ExpenseStatus.Confirmed ? (
          <SettlementBadge settlement={expense.settlement} />
        ) : null}
      </div>
    ),
  },
  { id: "amount", label: "Valor", cell: (expense) => formatMoney(expense.amountCents) },
];
