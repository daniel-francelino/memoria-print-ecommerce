import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ExpenseForm } from "@/components/erp/costs/expense-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/expenses/new")({
  head: adminHead("Nova despesa"),
  beforeLoad: ({ context }) => requireAction(context, Action.Expenses.Create),
  component: NewExpensePage,
});

function NewExpensePage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Nova despesa"
        description="Salve como rascunho ou confirme já. Uma despesa confirmada não se edita: anula-se e regista-se outra."
        breadcrumbs={[
          { label: "Finanças" },
          { label: "Despesas", to: "/admin/expenses" },
          { label: "Nova" },
        ]}
      />
      <ExpenseForm />
    </div>
  );
}
