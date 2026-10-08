import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListToolbar } from "@/components/admin/list-content";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { PageHeader } from "@/components/admin/page-header";
import { ResultGate } from "@/components/admin/result-gate";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import { CloneProductDialog } from "@/components/catalog/clone-product-dialog";
import { ProductListFilters } from "@/components/catalog/product-list-filters";
import {
  PRODUCT_PAGE_SIZE,
  productColumns,
  productDeleteBlock,
  productTabs,
  type ProductTab,
} from "@/components/catalog/product-columns";
import { ProductForm } from "@/components/catalog/product-form";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { useProductFilters } from "@/hooks/use-product-filters";
import { useProductThumbs } from "@/hooks/use-thumbs";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  deleteProduct,
  listProductFilters,
  listProductFormOptions,
  listProducts,
} from "@/lib/catalog/products.functions";
import type { ProductListItem } from "@/lib/catalog/types";
import { sortRequest } from "@/lib/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/list-table";

export const Route = createFileRoute("/admin/_app/products/")({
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
      removed: (product) => `Produto «${product.name}» eliminado.`,
      removedMany: (count) =>
        count === 1 ? "1 produto eliminado." : `${count} produtos eliminados.`,
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} produto(s) não eliminado(s). Só os rascunhos podem ser eliminados; arquive os restantes na respetiva ficha.`,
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
          title: "Eliminar produto?",
          confirmLabel: "Eliminar produto",
          description: (product) =>
            `O produto «${product.name}» será eliminado. Só é possível eliminar produtos em rascunho; os restantes devem ser arquivados.`,
        }}
        bulk={{
          title: "Eliminar produtos selecionados?",
          confirmLabel: "Eliminar selecionados",
          description: (count) => (
            <p>
              Serão processados {count} produtos. Só os rascunhos são eliminados; os restantes
              continuam selecionados para que possa arquivá-los na respetiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
