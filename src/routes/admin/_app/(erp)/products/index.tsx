import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ResultGate } from "@/components/shared/admin/result-gate";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import { CloneProductDialog } from "@/components/erp/catalog/clone-product-dialog";
import { ProductListFilters } from "@/components/erp/catalog/product-list-filters";
import {
  PRODUCT_PAGE_SIZE,
  productColumns,
  productDeleteBlock,
  productTabs,
  type ProductTab,
} from "@/components/erp/catalog/product-columns";
import { ProductForm } from "@/components/erp/catalog/product-form";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { useProductFilters } from "@/hooks/erp/catalog/use-product-filters";
import { useProductThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  deleteProduct,
  listProductFilters,
  listProductFormOptions,
  listProducts,
} from "@/lib/erp/catalog/products.functions";
import type { ProductListItem } from "@/lib/erp/catalog/types";
import { sortRequest } from "@/lib/shared/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";

export const Route = createFileRoute("/admin/_app/(erp)/products/")({
  head: adminHead("Produtos"),
  beforeLoad: ({ context }) => requireAction(context, "products.view"),
  component: ProductsPage,
});

function ProductsPage() {
  const auth = useAuth();
  const router = useRouter();
  const canDelete = can(auth, "products.delete");

  const list = useListState<ProductTab>("active");
  const filters = useProductFilters(list);
  // A new product starts as a draft: go straight to its page to add the variations.
  const sheet = useEditorSheet<ProductListItem>(["products"], {
    onCreated: (productId) =>
      router.navigate({ to: "/admin/products/$productId", params: { productId } }),
  });

  const { data: filterOptions } = useQuery({
    queryKey: ["product-filters"],
    queryFn: () => listProductFilters(),
  });

  // Options of the creation form are only needed once the panel is opened.
  const { data: formOptions } = useQuery({
    queryKey: ["product-form-options"],
    queryFn: () => listProductFormOptions(),
    enabled: sheet.editor !== null,
  });

  const query = useQuery({
    queryKey: ["products", list.status, filters.values, list.debouncedSearch, list.page, list.sort],
    queryFn: () =>
      listProducts({
        data: {
          page: list.page,
          pageSize: PRODUCT_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...sortRequest(list.sort),
          ...filters.params,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: PRODUCT_PAGE_SIZE });
  const thumbs = useProductThumbs(table.rows.map((row) => row.id));

  const [cloning, setCloning] = useState<{ id: string; name: string } | null>(null);

  const records = useDeleteRecords<ProductListItem>({
    queryKey: ["products"],
    deleteRecord: (id) => deleteProduct({ data: { id } }),
    list: { ...list, pageSize: PRODUCT_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (product) => `Produto «${product.name}» excluído.`,
      removedMany: (count) =>
        count === 1 ? "1 produto excluído." : `${count} produtos excluídos.`,
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} produto(s) não excluído(s). Só os rascunhos podem ser excluídos; arquive os restantes na respectiva ficha.`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produtos"
        description="As fichas do que vende. Os preços e os SKUs ficam nas variações de cada produto."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Produtos" }]}
        actions={
          <ListHeaderActions
            createLabel="Novo produto"
            canCreate={can(auth, "products.create")}
            onCreate={() => sheet.open()}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      <ListToolbar<ProductTab>
        tabs={productTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome ou SKU"
        extra={
          <ProductListFilters
            filters={filters}
            categories={filterOptions?.ok ? filterOptions.categories : []}
            collections={filterOptions?.ok ? filterOptions.collections : []}
          />
        }
      />

      <DataTable
        {...table}
        refreshing={table.refreshing || records.deleting}
        caption="Produtos do catálogo"
        columns={productColumns(thumbs)}
        rowKey={(product) => product.id}
        rowLabel={(product) => product.name}
        actions={rowActionsFor<ProductListItem>({
          onEdit: can(auth, "products.update")
            ? (product) =>
                void router.navigate({
                  to: "/admin/products/$productId",
                  params: { productId: product.id },
                })
            : undefined,
          onClone: can(auth, "products.create") ? setCloning : undefined,
          onDelete: canDelete ? records.setRemoving : undefined,
          deleteBlockedReason: productDeleteBlock,
        })}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
                rowDisabledReason: productDeleteBlock,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={Package}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há produtos"
            emptyDescription="Crie um produto e depois as suas variações."
            noResultsDescription="Tente outro nome ou SKU, ou altere os filtros."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Novo produto"
        description="O produto nasce como rascunho. Depois acrescente as variações com SKU e preço."
        formId="product-editor-form"
        busy={sheet.formState.busy}
        saveDisabled={!formOptions?.ok}
      >
        {sheet.editor ? (
          <ResultGate
            result={formOptions}
            isEmpty={(options) => options.categories.length === 0}
            empty={{
              title: "Ainda não há categorias ativas",
              description: "Crie uma categoria antes de criar o primeiro produto.",
            }}
          >
            {(options) => (
              <ProductForm
                id="product-editor-form"
                categories={options.categories}
                collections={options.collections}
                onSaved={sheet.saved}
                onStateChange={sheet.setFormState}
              />
            )}
          </ResultGate>
        ) : null}
      </EditorSheet>

      <CloneProductDialog product={cloning} onClose={() => setCloning(null)} />

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Excluir produto?",
          confirmLabel: "Excluir produto",
          description: (product) =>
            `O produto «${product.name}» será excluído. Só é possível excluir produtos em rascunho; os restantes devem ser arquivados.`,
        }}
        bulk={{
          title: "Excluir produtos selecionados?",
          confirmLabel: "Excluir selecionados",
          description: (count) => (
            <p>
              Serão processados {count} produtos. Só os rascunhos são excluídos; os restantes
              continuam selecionados para que possa arquivá-los na respectiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
