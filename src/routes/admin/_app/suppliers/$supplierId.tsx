import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Plus, ShoppingBasket } from "lucide-react";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { RecordUnavailable } from "@/components/admin/record-unavailable";
import { ListSkeleton, PageSkeleton } from "@/components/admin/skeletons";
import { PurchaseStatusBadge } from "@/components/purchases/purchase-status-badge";
import { SupplierForm } from "@/components/suppliers/supplier-form";
import { SupplierItemsSection } from "@/components/suppliers/supplier-items-section";
import { SupplierStatusActions } from "@/components/suppliers/supplier-status-actions";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { listPurchases } from "@/lib/purchases/purchases.functions";
import { getSupplier } from "@/lib/purchases/suppliers.functions";
import { supplierStatusLabels } from "@/lib/purchases/types";
import { ALL } from "@/lib/enums";

export const Route = createFileRoute("/admin/_app/suppliers/$supplierId")({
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
    <section
      aria-labelledby="supplier-purchases"
      className="space-y-3 rounded-2xl border border-border bg-card p-5"
    >
      <h2
        id="supplier-purchases"
        className="flex items-center gap-2 font-display text-xl text-foreground"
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
    </section>
  );
}
