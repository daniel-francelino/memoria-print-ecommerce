import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Store } from "lucide-react";

import { DataTable } from "@/components/admin/data-table";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  SUPPLIER_PAGE_SIZE,
  supplierColumns,
  supplierTabs,
  type SupplierTab,
} from "@/components/suppliers/supplier-columns";
import { SupplierForm } from "@/components/suppliers/supplier-form";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listTableProps, rowActionsFor } from "@/lib/list-table";
import { listSuppliers } from "@/lib/purchases/suppliers.functions";
import type { SupplierListItem } from "@/lib/purchases/types";

export const Route = createFileRoute("/admin/_app/suppliers/")({
  head: adminHead("Fornecedores"),
  beforeLoad: ({ context }) => requireAction(context, "supply.view"),
  component: SuppliersPage,
});

function SuppliersPage() {
  const router = useRouter();
  const auth = useAuth();
  const canManage = can(auth, "supply.manage");

  const list = useListState<SupplierTab>("active");
  // A new supplier opens its own page, where its items are added.
  const sheet = useEditorSheet<SupplierListItem>(["suppliers"], {
    onCreated: (id) =>
      router.navigate({ to: "/admin/suppliers/$supplierId", params: { supplierId: id } }),
  });

  const query = useQuery({
    queryKey: ["suppliers", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listSuppliers({
        data: {
          page: list.page,
          pageSize: SUPPLIER_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: SUPPLIER_PAGE_SIZE });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fornecedores"
        description="A quem se compra o material, com contactos, condições habituais e o que cada um vende."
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
        placeholder="Pesquisar por nome, contacto ou email"
      />

      <DataTable
        {...table}
        caption="Fornecedores"
        columns={supplierColumns}
        rowKey={(supplier) => supplier.id}
        rowLabel={(supplier) => supplier.name}
        actions={rowActionsFor<SupplierListItem>({
          onEdit: (supplier) =>
            void router.navigate({
              to: "/admin/suppliers/$supplierId",
              params: { supplierId: supplier.id },
            }),
        })}
        empty={
          <SearchableEmptyState
            icon={Store}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há fornecedores"
            emptyDescription="Registe a gráfica, a papelaria ou a loja a quem compra. Só o nome é obrigatório."
            noResultsDescription="Tente outro nome ou contacto, ou outro separador."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Novo fornecedor"
        description="Só o nome é obrigatório. Depois de guardar, acrescente o que compra a este fornecedor."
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
