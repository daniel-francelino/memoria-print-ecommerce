import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Plus, ShoppingBasket } from "lucide-react";

import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { ListSkeleton, PageSkeleton } from "@/components/shared/admin/skeletons";
import { PurchaseStatusBadge } from "@/components/erp/purchases/purchase-status-badge";
import { SupplierForm } from "@/components/erp/suppliers/supplier-form";
import { SupplierItemsSection } from "@/components/erp/suppliers/supplier-items-section";
import { SupplierStatusActions } from "@/components/erp/suppliers/supplier-status-actions";
import { Button } from "@/components/shared/ui/button";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/shared/format";
import { listPurchases } from "@/lib/erp/purchases/purchases.functions";
import { getSupplier } from "@/lib/erp/purchases/suppliers.functions";
import { supplierStatusLabels } from "@/lib/erp/purchases/types";
import { ALL } from "@/lib/shared/enums";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(erp)/suppliers/$supplierId")({
  head: adminHead("Fornecedor"),
  beforeLoad: ({ context }) => requireAction(context, "supply.view"),
  loader: async ({ params }) => ({
    result: await getSupplier({ data: { id: params.supplierId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: SupplierPage,
});

function SupplierPage() {
  const { result } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Fornecedor indisponível"
        message={result.message}
        backTo="/admin/suppliers"
        backLabel="Voltar aos fornecedores"
      />
    );
  }

  const { supplier, items } = result;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <PageHeader
        title={supplier.name}
        breadcrumbs={[
          { label: "Operação" },
          { label: "Compras" },
          { label: "Fornecedores", to: "/admin/suppliers" },
          { label: supplier.name },
        ]}
        actions={
          <>
            <ActiveStatusBadge
              status={supplier.status}
              label={supplierStatusLabels[supplier.status]}
            />
            <SupplierStatusActions supplier={supplier} />
          </>
        }
      />

      <SupplierForm key={supplier.id} supplier={supplier} readOnly={!can(auth, "supply.manage")} />

      <SupplierItemsSection supplier={supplier} items={items} />

      <Purchases supplierId={supplier.id} />
    </div>
  );
}

const rowClass =
  "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm transition-colors hover:bg-accent";

/** The latest purchases from this supplier: the history by supplier. */
function Purchases({ supplierId }: { supplierId: string }) {
  const auth = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["purchases", "supplier", supplierId],
    queryFn: () =>
      listPurchases({
        data: { page: 1, pageSize: 10, status: ALL, supplierId },
      }),
  });

  return (
    <SectionCard className="space-y-3"
      aria-labelledby="supplier-purchases"
     
    >
      <h2
        id="supplier-purchases"
        className="flex items-center gap-2 heading-card text-foreground"
      >
        <ShoppingBasket className="size-5 text-argila" aria-hidden="true" />
        Compras
      </h2>
      {isLoading ? (
        <ListSkeleton rows={2} height="h-10" />
      ) : !data?.ok ? (
        <p className="text-sm text-destructive">
          {data?.message ?? "Não foi possível carregar as compras."}
        </p>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon={ShoppingBasket}
          title="Nenhuma compra a este fornecedor"
          description="As compras pedidas a este fornecedor aparecem aqui, com o estado de cada uma."
          action={
            can(auth, "supply.manage") ? (
              <Button asChild>
                <Link to="/admin/purchases/new" search={{ supplier: supplierId }}>
                  <Plus aria-hidden="true" />
                  Nova compra
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-2">
          {data.rows.map((purchase) => (
            <li key={purchase.id}>
              <Link
                to="/admin/purchases/$purchaseId"
                params={{ purchaseId: purchase.id }}
                className={rowClass}
              >
                <span>
                  <span className="font-medium text-foreground">{purchase.number}</span>
                  <span className="ml-2 text-muted-foreground">
                    {purchase.orderedOn ? formatDate(purchase.orderedOn) : "rascunho"}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-foreground">{formatMoney(purchase.totalCents)}</span>
                  <PurchaseStatusBadge state={purchase.state} overdue={purchase.overdue} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
