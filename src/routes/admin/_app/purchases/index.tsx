import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { PackageCheck, PackageSearch, ShoppingBasket } from "lucide-react";

import { DataTable } from "@/components/admin/data-table";
import { FocusChip } from "@/components/admin/focus-chip";
import { ListFilters } from "@/components/admin/list-filters";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  PURCHASE_PAGE_SIZE,
  purchaseColumns,
  purchaseTabs,
  type PurchaseTab,
} from "@/components/purchases/purchase-columns";
import { Button } from "@/components/ui/button";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listSuppliers } from "@/lib/purchases/suppliers.functions";
import {
  purchaseFocusLabels,
  purchaseFocusSchema,
  type PurchaseFocus,
} from "@/lib/dashboard/focus";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { listPurchases } from "@/lib/purchases/purchases.functions";
import type { PurchaseListItem } from "@/lib/purchases/types";
import { ALL } from "@/lib/enums";
import { useState } from "react";

export const Route = createFileRoute("/admin/_app/purchases/")({
  head: adminHead("Compras"),
  beforeLoad: ({ context }) => requireAction(context, "supply.view"),
  loader: () => listSuppliers({ data: { page: 1, pageSize: 50, status: ALL } }),
  // Situation the dashboard narrowed the list to.
  validateSearch: (search: Record<string, unknown>): { focus?: PurchaseFocus | undefined } => {
    const parsed = purchaseFocusSchema.safeParse(search["focus"]);
    return parsed.success ? { focus: parsed.data } : {};
  },
  component: PurchasesPage,
});

function PurchasesPage() {
  const router = useRouter();
  const auth = useAuth();
  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const supplierResult = Route.useLoaderData();
  const suppliers = supplierResult.ok ? supplierResult.rows : [];
  const [supplierId, setSupplierId] = useState(ALL);
  const list = useListState<PurchaseTab>("open");

  const query = useQuery({
    queryKey: ["purchases", list.status, focus, supplierId, list.debouncedSearch, list.page],
    queryFn: () =>
      listPurchases({
        data: {
          page: list.page,
          pageSize: PURCHASE_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(supplierId !== ALL ? { supplierId } : {}),
          ...(focus ? { focus } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: PURCHASE_PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compras"
        description="O que se pede aos fornecedores: o que está a caminho, o que chegou e o que ainda falta."
        breadcrumbs={[{ label: "Operação" }, { label: "Compras" }]}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => void router.navigate({ to: "/admin/purchases/needs" })}
            >
              <PackageSearch aria-hidden="true" />O que falta comprar
            </Button>
            {can(auth, "supply.manage") && can(auth, "supply.receive") ? (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void router.navigate({ to: "/admin/purchases/new", search: { received: true } })
                }
              >
                <PackageCheck aria-hidden="true" />
                Compra já feita
              </Button>
            ) : null}
            <ListHeaderActions
              createLabel="Nova compra"
              canCreate={can(auth, "supply.manage")}
              onCreate={() => void router.navigate({ to: "/admin/purchases/new" })}
              canDelete={false}
              selectedCount={0}
              deleting={false}
              onDeleteSelected={() => undefined}
            />
          </>
        }
      />

      {focus ? (
        <FocusChip
          label={purchaseFocusLabels[focus]}
          onClear={() => void navigate({ search: {}, replace: true })}
        />
      ) : null}

      <ListToolbar<PurchaseTab>
        tabs={purchaseTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por número, fornecedor ou referência"
        extra={
          <ListFilters
            groups={[
              {
                id: "supplier",
                label: "Fornecedor",
                value: supplierId,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todos os fornecedores" },
                  ...suppliers.map((supplier) => ({
                    value: supplier.id,
                    label: supplier.name,
                  })),
                ],
                onChange: (value) => {
                  setSupplierId(value);
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />

      <DataTable
        {...table}
        caption="Compras"
        columns={purchaseColumns}
        rowKey={(purchase) => purchase.id}
        rowLabel={(purchase) => purchase.number}
        actions={rowActionsFor<PurchaseListItem>({
          onEdit: (purchase) =>
            void router.navigate({
              to: "/admin/purchases/$purchaseId",
              params: { purchaseId: purchase.id },
            }),
        })}
        empty={
          <SearchableEmptyState
            icon={ShoppingBasket}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há compras"
            emptyDescription="Crie uma compra a partir do que falta, ou registe uma compra já feita na loja."
            noResultsDescription="Tente outro número ou fornecedor, ou outro separador."
          />
        }
      />
    </div>
  );
}
