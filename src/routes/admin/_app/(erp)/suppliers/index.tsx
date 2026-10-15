import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Check, CircleOff, Store } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/shared/admin/data-table";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  SUPPLIER_PAGE_SIZE,
  supplierColumns,
  supplierTabs,
  type SupplierTab,
} from "@/components/erp/suppliers/supplier-columns";
import { SupplierForm } from "@/components/erp/suppliers/supplier-form";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { sortRequest } from "@/lib/shared/list-sort";
import { listSuppliers, setSupplierStatus } from "@/lib/erp/purchases/suppliers.functions";
import {
  supplierKindLabels,
  SupplierStatus,
  type SupplierKind,
  type SupplierListItem,
} from "@/lib/erp/purchases/types";
import { ALL } from "@/lib/shared/enums";

export const Route = createFileRoute("/admin/_app/(erp)/suppliers/")({
  head: adminHead("Fornecedores"),
  beforeLoad: ({ context }) => requireAction(context, "supply.view"),
  component: SuppliersPage,
});

function SuppliersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const auth = useAuth();
  const canManage = can(auth, "supply.manage");
  const action = useServerAction();

  const list = useListState<SupplierTab>("active");
  const [kind, setKind] = useState<SupplierKind | typeof ALL>(ALL);
  const [deactivating, setDeactivating] = useState<SupplierListItem | null>(null);
  // A new supplier opens its own page, where its items are added.
  const sheet = useEditorSheet<SupplierListItem>(["suppliers"], {
    onCreated: (id) =>
      router.navigate({ to: "/admin/suppliers/$supplierId", params: { supplierId: id } }),
  });

  const query = useQuery({
    queryKey: ["suppliers", list.status, kind, list.debouncedSearch, list.page, list.sort],
    queryFn: () =>
      listSuppliers({
        data: {
          page: list.page,
          pageSize: SUPPLIER_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(kind !== ALL ? { kind } : {}),
          ...sortRequest(list.sort),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: SUPPLIER_PAGE_SIZE });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["suppliers"] });
  const baseActions = rowActionsFor<SupplierListItem>({
    onEdit: (supplier) =>
      void router.navigate({
        to: "/admin/suppliers/$supplierId",
        params: { supplierId: supplier.id },
      }),
  });
  // Make inactive (it leaves the new purchases) or active again, without opening the record.
  const actions = (supplier: SupplierListItem) => [
    ...(baseActions?.(supplier) ?? []),
    ...(canManage
      ? [
          supplier.status === SupplierStatus.Inactive
            ? {
                id: "activate",
                label: "Reativar",
                icon: Check,
                onSelect: () =>
                  void action.run(
                    () =>
                      setSupplierStatus({
                        data: { id: supplier.id, status: SupplierStatus.Active },
                      }),
                    { success: "Fornecedor reativado.", after: refresh },
                  ),
              }
            : {
                id: "deactivate",
                label: "Inativar",
                icon: CircleOff,
                destructive: true,
                onSelect: () => setDeactivating(supplier),
              },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fornecedores"
        description="A quem se compra o material, com contatos, condições habituais e o que cada um vende."
        breadcrumbs={[{ label: "Operação" }, { label: "Compras" }, { label: "Fornecedores" }]}
        actions={
          <ListHeaderActions
            createLabel="Novo fornecedor"
            canCreate={canManage}
            onCreate={() => sheet.open()}
            canDelete={false}
            selectedCount={0}
            deleting={false}
            onDeleteSelected={() => undefined}
          />
        }
      />

      <ListToolbar<SupplierTab>
        tabs={supplierTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome, contato ou email"
        extra={
          <ListFilters
            groups={[
              {
                id: "kind",
                label: "Tipo",
                value: kind,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todos os tipos" },
                  ...(Object.keys(supplierKindLabels) as SupplierKind[]).map((item) => ({
                    value: item,
                    label: supplierKindLabels[item],
                  })),
                ],
                onChange: (value) => {
                  setKind(value as SupplierKind | typeof ALL);
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />

      <DataTable
        {...table}
        caption="Fornecedores"
        columns={supplierColumns}
        rowKey={(supplier) => supplier.id}
        rowLabel={(supplier) => supplier.name}
        actions={actions}
        empty={
          <SearchableEmptyState
            icon={Store}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há fornecedores"
            emptyDescription="Registre a gráfica, a papelaria ou a loja a quem compra. Só o nome é obrigatório."
            noResultsDescription="Tente outro nome ou contato, ou outro separador."
          />
        }
      />

      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(open) => !open && setDeactivating(null)}
        destructive
        busy={action.busy}
        title="Inativar fornecedor?"
        description={
          <p>
            «{deactivating?.name}» deixa de aparecer em compras novas. As compras e despesas já
            registradas continuam como estão.
          </p>
        }
        confirmLabel="Inativar"
        onConfirm={() =>
          deactivating
            ? action.run(
                () =>
                  setSupplierStatus({
                    data: { id: deactivating.id, status: SupplierStatus.Inactive },
                  }),
                { success: "Fornecedor inativado.", after: refresh },
              )
            : false
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Novo fornecedor"
        description="Só o nome é obrigatório. Depois de salvar, acrescente o que compra a este fornecedor."
        formId="supplier-editor-form"
        busy={sheet.formState.busy}
      >
        {sheet.editor ? (
          <SupplierForm
            id="supplier-editor-form"
            onSaved={sheet.saved}
            onStateChange={sheet.setFormState}
          />
        ) : null}
      </EditorSheet>
    </div>
  );
}
