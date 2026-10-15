import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { PurchaseForm } from "@/components/erp/purchases/purchase-form";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { listSupplierOptions } from "@/lib/erp/purchases/suppliers.functions";
import { PurchaseState } from "@/lib/erp/purchases/types";

export const Route = createFileRoute("/admin/_app/(erp)/purchases/new")({
  head: adminHead("Nova compra"),
  beforeLoad: ({ context }) => requireAction(context, "supply.manage"),
  // `received` records a purchase already made and received (bought in the shop).
  validateSearch: (
    search: Record<string, unknown>,
  ): { received?: true | undefined; supplier?: string | undefined } => ({
    received: search["received"] === true || search["received"] === "true" ? true : undefined,
    supplier:
      typeof search["supplier"] === "string" && /^[0-9a-f-]{36}$/i.test(search["supplier"])
        ? search["supplier"]
        : undefined,
  }),
  loader: async () => ({ suppliers: await listSupplierOptions() }),
  pendingComponent: () => <PageSkeleton />,
  component: NewPurchasePage,
});

function NewPurchasePage() {
  const { suppliers } = Route.useLoaderData();
  const { received, supplier } = Route.useSearch();
  const { auth } = Route.useRouteContext();
  // Recording a received purchase also puts the material in the stock.
  const canReceive = can(auth, "supply.receive");
  const mode = received && canReceive ? "received" : "draft";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title={mode === PurchaseState.Received ? "Registrar compra já feita" : "Nova compra"}
        description={
          mode === PurchaseState.Received
            ? "Para o que comprou na loja e trouxe logo: fica no histórico do fornecedor e o material entra no estoque."
            : "Prepare o pedido. Pode guardá-lo como rascunho (serve de lista de compras) ou marcá-lo como pedido."
        }
        breadcrumbs={[
          { label: "Operação" },
          { label: "Compras", to: "/admin/purchases" },
          { label: mode === PurchaseState.Received ? "Compra já feita" : "Nova compra" },
        ]}
      />
      <PurchaseForm
        key={mode}
        mode={mode}
        suppliers={suppliers.ok ? suppliers.suppliers : []}
        initialSupplierId={supplier}
      />
    </div>
  );
}
