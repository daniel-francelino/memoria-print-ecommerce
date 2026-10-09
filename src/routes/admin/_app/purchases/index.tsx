import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { Ban, PackageCheck, PackageSearch, Send, ShoppingBasket } from "lucide-react";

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
import {
  PurchaseCancelDialog,
  PurchaseOrderDialog,
  PurchaseReceiveDialog,
  type PurchaseRef,
} from "@/components/purchases/purchase-list-dialogs";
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
import { sortRequest } from "@/lib/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { listPurchases } from "@/lib/purchases/purchases.functions";
import { PurchaseState, type PurchaseListItem } from "@/lib/purchases/types";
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
  const queryClient = useQueryClient();
  const auth = useAuth();
  const navigate = useNavigate({ from: Route.fullPath });
  const { focus } = Route.useSearch();
  const supplierResult = Route.useLoaderData();
  const suppliers = supplierResult.ok ? supplierResult.rows : [];
  const [supplierId, setSupplierId] = useState(ALL);
  const list = useListState<PurchaseTab>("open");

  const query = useQuery({
    queryKey: [
      "purchases",
      list.status,
      focus,
      supplierId,
      list.debouncedSearch,
      list.page,
      list.sort,
    ],
    queryFn: () =>
      listPurchases({
        data: {
          page: list.page,
          pageSize: PURCHASE_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(supplierId !== ALL ? { supplierId } : {}),
          ...(focus ? { focus } : {}),
          ...sortRequest(list.sort),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: PURCHASE_PAGE_SIZE });

  // Order a draft, record what arrived and cancel what is still to come, for who may.
  const [ordering, setOrdering] = useState<PurchaseRef | null>(null);
  const [receiving, setReceiving] = useState<PurchaseRef | null>(null);
  const [cancelling, setCancelling] = useState<PurchaseRef | null>(null);
  const canManage = can(auth, "supply.manage");
  const canReceive = can(auth, "supply.receive");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["purchases"] });
  const baseActions = rowActionsFor<PurchaseListItem>({
    onEdit: (purchase) =>
      void router.navigate({
        to: "/admin/purchases/$purchaseId",
        params: { purchaseId: purchase.id },
      }),
  });
  const actions = (purchase: PurchaseListItem) => {
    const ref = {
      id: purchase.id,
      number: purchase.number,
      supplierName: purchase.supplierName,
      expectedOn: purchase.expectedOn,
    };
    const waiting =
      purchase.state === PurchaseState.Ordered || purchase.state === PurchaseState.Partial;
    return [
      ...(baseActions?.(purchase) ?? []),
      ...(canManage && purchase.state === PurchaseState.Draft
        ? [{ id: "order", label: "Pedir", icon: Send, onSelect: () => setOrdering(ref) }]
        : []),
      ...(canReceive && waiting
        ? [
            {
              id: "receive",
              label: "Chegou",
              icon: PackageCheck,
              onSelect: () => setReceiving(ref),
            },
          ]
        : []),
      ...(canManage && waiting
        ? [
            {
              id: "cancel",
              label: "Cancelar",
              icon: Ban,
              destructive: true,
              onSelect: () => setCancelling(ref),
            },
          ]
        : []),
    ];
  };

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
        actions={actions}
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

      <PurchaseOrderDialog purchase={ordering} onClose={() => setOrdering(null)} onDone={refresh} />
      <PurchaseReceiveDialog
        purchase={receiving}
        onClose={() => setReceiving(null)}
        onDone={refresh}
      />
      <PurchaseCancelDialog
        purchase={cancelling}
        onClose={() => setCancelling(null)}
        onDone={refresh}
      />
    </div>
  );
}
