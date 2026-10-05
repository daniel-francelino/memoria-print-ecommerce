import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { ExpenseForm } from "@/components/costs/expense-form";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";

export const Route = createFileRoute("/admin/_app/expenses/new")({
  head: adminHead("Nova despesa"),
  beforeLoad: ({ context }) => requireAction(context, "expenses.create"),
  component: NewExpensePage,
});

function NewExpensePage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Nova despesa"
        description="Guarde como rascunho ou confirme já. Uma despesa confirmada não se edita: anula-se e regista-se outra."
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
