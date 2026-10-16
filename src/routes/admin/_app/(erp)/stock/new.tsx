import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { StockItemForm } from "@/components/erp/stock/item-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/stock/new")({
  head: adminHead("Novo item de estoque"),
  beforeLoad: ({ context }) => requireAction(context, Action.Stock.ManageItems),
  component: NewStockItemPage,
});

function NewStockItemPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Novo item de estoque"
        description="Embalagens e materiais. O item nasce sem quantidade: a primeira entrada é um movimento."
        breadcrumbs={[
          { label: "Operação" },
          { label: "Stock" },
          { label: "Materiais", to: "/admin/stock/materials" },
          { label: "Novo item" },
        ]}
      />
      <StockItemForm />
    </div>
  );
}
