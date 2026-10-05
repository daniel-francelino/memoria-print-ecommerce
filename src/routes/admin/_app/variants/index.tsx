import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Boxes, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import {
  DataTable,
  type DataTableAction,
  type DataTableColumn,
} from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { FilterPopover } from "@/components/admin/filter-popover";
import { ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { VariantForm } from "@/components/catalog/variant-form";
import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useListState } from "@/hooks/use-list-state";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { activeStatusLabels, supplyLabels, type Supply, type Variant } from "@/lib/catalog/types";
import {
  deleteVariant,
  listProductsForVariants,
  listVariants,
} from "@/lib/catalog/variants.functions";
import { formatMoney } from "@/lib/format";
import { getVariantThumbs } from "@/lib/media/links.functions";

export const Route = createFileRoute("/admin/_app/variants/")({
  head: adminHead("Variações"),
  beforeLoad: ({ context }) => requireAction(context, "variants.view"),
  component: VariantsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "active" | "inactive";
type SupplyFilter = "all" | Supply;

function VariantsPage() {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useListState<Tab>("all");
  const [supply, setSupply] = useState<SupplyFilter>("all");
  const [editorOpen, setEditorOpen] = useState(false);
  const [formState, setFormState] = useState({ dirty: false, busy: false });
  const confirmDiscard = useUnsavedChanges(formState.dirty);
  const [removing, setRemoving] = useState<Variant | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleteLock = useRef(false);
  const bulkDeleteLock = useRef(false);
  const editorTrigger = useRef<HTMLElement | null>(null);

  // The products to choose from are only needed once the panel is opened.
  const { data: productOptions } = useQuery({
    queryKey: ["variant-product-options"],
    queryFn: () => listProductsForVariants(),
    enabled: editorOpen,
  });

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["variants", list.status, supply, list.debouncedSearch, list.page],
    queryFn: () =>
      listVariants({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          supply,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const { data: thumbs } = useQuery({
    queryKey: ["variant-thumbs", data?.ok ? data.rows.map((row) => row.id) : []],
    queryFn: () =>
      getVariantThumbs({ data: { variantIds: data?.ok ? data.rows.map((row) => row.id) : [] } }),
    enabled: !!data?.ok && data.rows.length > 0,
  });
  const thumbOf = (id: string) => (thumbs?.ok ? thumbs.thumbs[id] : undefined);

  const seeCosts = data?.ok ? data.canSeeCosts : false;
  const canDelete = can(auth, "variants.delete");
  const canCreate = can(auth, "variants.create");
  const canPrice = can(auth, "prices.update");
  const canCost = can(auth, "costs.view") && canPrice;

  function openEditor() {
    editorTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFormState({ dirty: false, busy: false });
    setEditorOpen(true);
  }

  async function closeEditor() {
    if (formState.busy) return;
    if (formState.dirty && !(await confirmDiscard())) return;
    setEditorOpen(false);
  }

  /** A new variation opens its own page, where stock, images and the rest are managed. */
  async function saved(createdId?: string) {
    setEditorOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["variants"] });
    if (createdId) {
      await router.navigate({ to: "/admin/variants/$variantId", params: { variantId: createdId } });
    }
  }

  async function remove() {
    if (!removing || deleteLock.current) return false;
    deleteLock.current = true;
    setDeleting(true);
    try {
      const result = await deleteVariant({ data: { id: removing.id } });
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(`Variação ${removing.sku} eliminada.`);
      setSelectedIds((current) => current.filter((id) => id !== removing.id));
      if (data?.ok && data.rows.length === 1 && list.page > 1) list.setPage(list.page - 1);
      await queryClient.invalidateQueries({ queryKey: ["variants"] });
      return true;
    } catch {
      toast.error("Não foi possível eliminar. Verifique a ligação e tente novamente.");
      return false;
    } finally {
      deleteLock.current = false;
      setDeleting(false);
    }
  }

  async function removeSelected() {
    if (selectedIds.length === 0 || bulkDeleteLock.current) return false;
    bulkDeleteLock.current = true;
    setDeleting(true);
    const failedIds: string[] = [];
    let removedCount = 0;
    try {
      for (const id of selectedIds) {
        try {
          const result = await deleteVariant({ data: { id } });
          if (result.ok) removedCount += 1;
          else failedIds.push(id);
        } catch {
          failedIds.push(id);
        }
      }

      setSelectedIds(failedIds);
      if (removedCount > 0) {
        toast.success(
          removedCount === 1 ? "1 variação eliminada." : `${removedCount} variações eliminadas.`,
        );
      }
      if (failedIds.length > 0) {
        toast.error(
          `${failedIds.length} variação(ões) não eliminada(s). Variações com movimentos de stock ou encomendas têm de ser desativadas na respetiva ficha.`,
        );
      }
      if (data?.ok && removedCount > 0) {
        const lastPage = Math.max(1, Math.ceil((data.total - removedCount) / PAGE_SIZE));
        if (list.page > lastPage) list.setPage(lastPage);
      }
      if (removedCount === 0) return false;
      await queryClient.invalidateQueries({ queryKey: ["variants"] });
      return true;
    } finally {
      bulkDeleteLock.current = false;
      setDeleting(false);
    }
  }

  function rowActions(): DataTableAction<Variant>[] {
    const actions: DataTableAction<Variant>[] = [];
    if (can(auth, "variants.update")) {
      actions.push({
        id: "edit",
        label: "Editar",
        icon: Pencil,
        onSelect: (variant) =>
          void router.navigate({
            to: "/admin/variants/$variantId",
            params: { variantId: variant.id },
          }),
      });
    }
    if (canDelete) {
      actions.push({
        id: "delete",
        label: "Eliminar",
        icon: Trash2,
        destructive: true,
        onSelect: setRemoving,
      });
    }
    return actions;
  }

  const columns: DataTableColumn<Variant>[] = [
    {
      id: "name",
      label: "Variação",
      cell: (variant) => (
        <div className="flex min-w-56 items-center gap-3">
          <MediaThumb url={thumbOf(variant.id)} alt="" className="size-12 shrink-0 rounded-md" />
          <div className="min-w-0">
            <Link
              to="/admin/variants/$variantId"
              params={{ variantId: variant.id }}
              className="font-medium text-azul underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {variant.productName} · {variant.label}
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">{variant.sku}</p>
          </div>
        </div>
      ),
    },
    {
      id: "supply",
      label: "Fornecimento",
      cell: (variant) =>
        `${supplyLabels[variant.supply]}${
          variant.supply === "made_to_order" && variant.leadTimeDays
            ? ` (${variant.leadTimeDays} dias úteis)`
            : ""
        }`,
    },
    {
      id: "price",
      label: "Preço",
      cell: (variant) => formatMoney(variant.priceCents),
    },
    ...(seeCosts
      ? [
          {
            id: "cost",
            label: "Custo estimado",
            cell: (variant: Variant) =>
              variant.costCents === null || variant.costCents === undefined
                ? "Desconhecido"
                : formatMoney(variant.costCents),
          },
        ]
      : []),
    {
      id: "status",
      label: "Estado",
      cell: (variant) => (
        <ActiveStatusBadge status={variant.status} label={activeStatusLabels[variant.status]} />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Variações"
        description="Tudo o que se vende em concreto: cada combinação de opções, com SKU, preço e fornecimento."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Variações" }]}
        actions={
          canCreate || (selectedIds.length > 0 && canDelete) ? (
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && canDelete ? (
                <Button
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => setConfirmBulkDelete(true)}
                >
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </Button>
              ) : null}
              {canCreate ? (
                <Button onClick={openEditor}>
                  <Plus aria-hidden="true" />
                  Nova variação
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "all", label: "Todas" },
          { value: "active", label: "Ativas" },
          { value: "inactive", label: "Inativas" },
        ]}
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
                options: [
                  { value: "all", label: "Todo o fornecimento" },
                  { value: "stock", label: supplyLabels.stock },
                  { value: "made_to_order", label: supplyLabels.made_to_order },
                ],
                onChange: (value) => {
                  setSupply(value as SupplyFilter);
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />
      />

      <DataTable
        caption="Variações do catálogo"
        columns={columns}
        rows={data?.ok ? data.rows : []}
        rowKey={(variant) => variant.id}
        rowLabel={(variant) => variant.sku}
        {...(can(auth, "variants.update") || canDelete ? { actions: rowActions } : {})}
        {...(canDelete
          ? { selection: { selectedIds, onChange: setSelectedIds, disabled: deleting } }
          : {})}
        loading={isLoading}
        refreshing={isFetching || deleting}
        error={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        empty={
          <EmptyState
            icon={Boxes}
            title={list.debouncedSearch ? "Nenhum resultado" : "Ainda não há variações"}
            description={
              list.debouncedSearch
                ? "Tente outro SKU ou altere os filtros."
                : "As variações criam-se a partir de um produto, com o SKU e o preço de cada combinação."
            }
            action={
              list.debouncedSearch ? (
                <Button variant="outline" onClick={() => list.setSearch("")}>
                  Limpar pesquisa
                </Button>
              ) : undefined
            }
          />
        }
        pagination={{
          page: list.page,
          pageSize: PAGE_SIZE,
          total: data?.ok ? data.total : 0,
          onPageChange: list.setPage,
        }}
      />

      <Sheet
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open) void closeEditor();
        }}
      >
        <SheetContent
          overlayClassName="bg-argila/40"
          className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editorTrigger.current?.focus();
          }}
        >
          <SheetHeader className="shrink-0 px-6 pb-6 pt-6 pr-14 text-left">
            <SheetTitle>Nova variação</SheetTitle>
            <SheetDescription>
              Escolha o produto, as opções e defina o SKU e o preço.
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            {editorOpen ? (
              productOptions?.ok ? (
                productOptions.products.length === 0 ? (
                  <EmptyState
                    title="Ainda não há produtos"
                    description="Crie primeiro um produto; as variações pertencem sempre a um produto."
                  />
                ) : (
                  <VariantForm
                    id="variant-editor-form"
                    products={productOptions.products}
                    canEdit
                    canEditPrice={canPrice}
                    canSeeCost={canCost}
                    canEditCost={canCost}
                    onSaved={saved}
                    onStateChange={setFormState}
                  />
                )
              ) : productOptions ? (
                <EmptyState
                  title="Não foi possível carregar o formulário"
                  description={productOptions.message}
                />
              ) : (
                <p className="text-sm text-muted-foreground">A carregar…</p>
              )
            ) : null}
          </div>
          <SheetFooter className="shrink-0 border-t border-border px-6 py-4 sm:justify-end sm:space-x-0">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => void closeEditor()}
                disabled={formState.busy}
              >
                <X aria-hidden="true" />
                Cancelar
              </Button>
              <Button
                type="submit"
                form="variant-editor-form"
                disabled={formState.busy || !productOptions?.ok}
              >
                <Save aria-hidden="true" />
                {formState.busy ? "A salvar…" : "Salvar"}
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title="Eliminar variação?"
        description={`A variação ${removing?.sku ?? ""} será eliminada. Variações com movimentos de stock ou encomendas não podem ser eliminadas; nesse caso, desative-as.`}
        confirmLabel="Eliminar variação"
        destructive
        busy={deleting}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title="Eliminar variações selecionadas?"
        description={
          <p>
            Serão processadas {selectedIds.length} variações. As que tiverem movimentos de stock ou
            encomendas não serão eliminadas e continuarão selecionadas para que possa desativá-las
            na respetiva ficha.
          </p>
        }
        confirmLabel="Eliminar selecionadas"
        destructive
        busy={deleting}
        onConfirm={removeSelected}
      />
    </div>
  );
}
