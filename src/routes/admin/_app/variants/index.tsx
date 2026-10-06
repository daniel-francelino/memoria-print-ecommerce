import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Boxes } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { FilterPopover } from "@/components/admin/filter-popover";
import { ListToolbar } from "@/components/admin/list-content";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { PageHeader } from "@/components/admin/page-header";
import { ResultGate } from "@/components/admin/result-gate";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
import {
  VARIANT_PAGE_SIZE,
  supplyFilterOptions,
  variantColumns,
  variantTabs,
  type SupplyFilter,
  type VariantTab,
} from "@/components/catalog/variant-columns";
import { VariantForm } from "@/components/catalog/variant-form";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { useVariantThumbs } from "@/hooks/use-thumbs";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import type { Variant } from "@/lib/catalog/types";
import { variantMoneyAccess } from "@/lib/catalog/variant-permissions";
import {
  deleteVariant,
  listProductsForVariants,
  listVariants,
} from "@/lib/catalog/variants.functions";
import { listTableProps, rowActionsFor } from "@/lib/list-table";

export const Route = createFileRoute("/admin/_app/variants/")({
  head: adminHead("Variações"),
  beforeLoad: ({ context }) => requireAction(context, "variants.view"),
  component: VariantsPage,
});

function VariantsPage() {
  const auth = useAuth();
  const router = useRouter();
  const canDelete = can(auth, "variants.delete");
  const { canEditPrice, canEditCost } = variantMoneyAccess(auth);

  const list = useListState<VariantTab>("active");
  const [supply, setSupply] = useState<SupplyFilter>("all");
  // A new variation opens its own page, where stock, images and the rest are managed.
  const sheet = useEditorSheet<Variant>(["variants"], {
    onCreated: (variantId) =>
      router.navigate({ to: "/admin/variants/$variantId", params: { variantId } }),
  });

  // The products to choose from are only needed once the panel is opened.
  const { data: productOptions } = useQuery({
    queryKey: ["variant-product-options"],
    queryFn: () => listProductsForVariants(),
    enabled: sheet.editor !== null,
  });

  const query = useQuery({
    queryKey: ["variants", list.status, supply, list.debouncedSearch, list.page],
    queryFn: () =>
      listVariants({
        data: {
          page: list.page,
          pageSize: VARIANT_PAGE_SIZE,
          status: list.status,
          supply,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: VARIANT_PAGE_SIZE });
  const thumbs = useVariantThumbs(table.rows.map((row) => row.id));

  const records = useDeleteRecords<Variant>({
    queryKey: ["variants"],
    deleteRecord: (id) => deleteVariant({ data: { id } }),
    list: { ...list, pageSize: VARIANT_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (variant) => `Variação ${variant.sku} eliminada.`,
      removedMany: (count) =>
        count === 1 ? "1 variação eliminada." : `${count} variações eliminadas.`,
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} variação(ões) não eliminada(s). Variações com movimentos de stock ou encomendas têm de ser desativadas na respetiva ficha.`,
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Variações"
        description="Tudo o que se vende em concreto: cada combinação de opções, com SKU, preço e fornecimento."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Variações" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova variação"
            canCreate={can(auth, "variants.create")}
            onCreate={() => sheet.open()}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
        }
      />

      <ListToolbar<VariantTab>
        tabs={variantTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por SKU"
        extra={
          <FilterPopover
            groups={[
              {
                id: "supply",
                label: "Fornecimento",
                value: supply,
                defaultValue: "all",
                options: supplyFilterOptions,
                onChange: (value) => {
                  setSupply(value as SupplyFilter);
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />

      <DataTable
        {...table}
        refreshing={table.refreshing || records.deleting}
        caption="Variações do catálogo"
        columns={variantColumns({
          thumbs,
          seeCosts: query.data?.ok ? query.data.canSeeCosts : false,
        })}
        rowKey={(variant) => variant.id}
        rowLabel={(variant) => variant.sku}
        actions={rowActionsFor<Variant>({
          onEdit: can(auth, "variants.update")
            ? (variant) =>
                void router.navigate({
                  to: "/admin/variants/$variantId",
                  params: { variantId: variant.id },
                })
            : undefined,
          onDelete: canDelete ? records.setRemoving : undefined,
        })}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
              }
            : undefined
        }
        empty={
          <SearchableEmptyState
            icon={Boxes}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle="Ainda não há variações"
            emptyDescription="As variações criam-se a partir de um produto, com o SKU e o preço de cada combinação."
            noResultsDescription="Tente outro SKU ou altere os filtros."
          />
        }
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title="Nova variação"
        description="Escolha o produto, as opções e defina o SKU e o preço."
        formId="variant-editor-form"
        busy={sheet.formState.busy}
        saveDisabled={!productOptions?.ok}
      >
        {sheet.editor ? (
          <ResultGate
            result={productOptions}
            isEmpty={(options) => options.products.length === 0}
            empty={{
              title: "Ainda não há produtos",
              description: "Crie primeiro um produto; as variações pertencem sempre a um produto.",
            }}
          >
            {(options) => (
              <VariantForm
                id="variant-editor-form"
                products={options.products}
                canEdit
                canEditPrice={canEditPrice}
                canSeeCost={canEditCost}
                canEditCost={canEditCost}
                onSaved={sheet.saved}
                onStateChange={sheet.setFormState}
              />
            )}
          </ResultGate>
        ) : null}
      </EditorSheet>

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Eliminar variação?",
          confirmLabel: "Eliminar variação",
          description: (variant) =>
            `A variação ${variant.sku} será eliminada. Variações com movimentos de stock ou encomendas não podem ser eliminadas; nesse caso, desative-as.`,
        }}
        bulk={{
          title: "Eliminar variações selecionadas?",
          confirmLabel: "Eliminar selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} variações. As que tiverem movimentos de stock ou encomendas
              não serão eliminadas e continuarão selecionadas para que possa desativá-las na
              respetiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
