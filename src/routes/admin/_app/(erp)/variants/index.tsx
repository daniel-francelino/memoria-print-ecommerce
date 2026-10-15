import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Boxes } from "lucide-react";
import { useState } from "react";

import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ResultGate } from "@/components/shared/admin/result-gate";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  VARIANT_PAGE_SIZE,
  supplyFilterOptions,
  variantColumns,
  variantTabs,
  type SupplyFilter,
  type VariantTab,
} from "@/components/erp/catalog/variant-columns";
import { VariantForm } from "@/components/erp/catalog/variant-form";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import type { Variant } from "@/lib/erp/catalog/types";
import { variantMoneyAccess } from "@/lib/erp/catalog/variant-permissions";
import {
  deleteVariant,
  listProductsForVariants,
  listVariants,
} from "@/lib/erp/catalog/variants.functions";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";

export const Route = createFileRoute("/admin/_app/(erp)/variants/")({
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
      removed: (variant) => `Variação ${variant.sku} excluída.`,
      removedMany: (count) =>
        count === 1 ? "1 variação excluída." : `${count} variações excluídas.`,
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} variação(ões) não excluída(s). Variações com movimentos de estoque ou encomendas precisam ser desativadas na respectiva ficha.`,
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
          <ListFilters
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
          title: "Excluir variação?",
          confirmLabel: "Excluir variação",
          description: (variant) =>
            `A variação ${variant.sku} será excluída. Variações com movimentos de estoque ou encomendas não podem ser excluídas; nesse caso, desative-as.`,
        }}
        bulk={{
          title: "Excluir variações selecionadas?",
          confirmLabel: "Excluir selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} variações. As que tiverem movimentos de estoque ou
              encomendas não serão excluídas e continuarão selecionadas para que possa desativá-las
              na respectiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
