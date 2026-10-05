import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Package, Pencil, Plus, Save, Trash2, X } from "lucide-react";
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
import { ProductForm } from "@/components/catalog/product-form";
import { MediaThumb } from "@/components/media/media-thumb";
import { Badge } from "@/components/ui/badge";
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
import {
  deleteProduct,
  listProductFilters,
  listProductFormOptions,
  listProducts,
} from "@/lib/catalog/products.functions";
import {
  offerLabels,
  productStatusLabels,
  type Offer,
  type ProductListItem,
} from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format";
import { getProductThumbs } from "@/lib/media/links.functions";

export const Route = createFileRoute("/admin/_app/products/")({
  head: adminHead("Produtos"),
  beforeLoad: ({ context }) => requireAction(context, "products.view"),
  component: ProductsPage,
});

const PAGE_SIZE = 10;
type Tab = "all" | "draft" | "active" | "archived";
const ALL = "all";

const priceText = (range: { min: number; max: number } | null) =>
  range === null
    ? "—"
    : range.min === range.max
      ? formatMoney(range.min)
      : `${formatMoney(range.min)} – ${formatMoney(range.max)}`;

function ProductsPage() {
  const auth = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useListState<Tab>("all");
  const [categoryId, setCategoryId] = useState(ALL);
  const [collectionId, setCollectionId] = useState(ALL);
  const [offer, setOffer] = useState(ALL);
  const [editorOpen, setEditorOpen] = useState(false);
  const [formState, setFormState] = useState({ dirty: false, busy: false });
  const confirmDiscard = useUnsavedChanges(formState.dirty);
  const [removing, setRemoving] = useState<ProductListItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleteLock = useRef(false);
  const bulkDeleteLock = useRef(false);
  const editorTrigger = useRef<HTMLElement | null>(null);

  const { data: filters } = useQuery({
    queryKey: ["product-filters"],
    queryFn: () => listProductFilters(),
  });

  // Options of the creation form are only needed once the panel is opened.
  const { data: formOptions } = useQuery({
    queryKey: ["product-form-options"],
    queryFn: () => listProductFormOptions(),
    enabled: editorOpen,
  });

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: [
      "products",
      list.status,
      categoryId,
      collectionId,
      offer,
      list.debouncedSearch,
      list.page,
    ],
    queryFn: () =>
      listProducts({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...(categoryId !== ALL ? { categoryId } : {}),
          ...(collectionId !== ALL ? { collectionId } : {}),
          ...(offer !== ALL ? { offer: offer as Offer } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  });

  const { data: thumbs } = useQuery({
    queryKey: ["product-thumbs", data?.ok ? data.rows.map((row) => row.id) : []],
    queryFn: () =>
      getProductThumbs({ data: { productIds: data?.ok ? data.rows.map((row) => row.id) : [] } }),
    enabled: !!data?.ok && data.rows.length > 0,
  });
  const thumbOf = (id: string) => (thumbs?.ok ? thumbs.thumbs[id] : undefined);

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

  /** A new product starts as a draft: go straight to its page to add the variations. */
  async function saved(createdId?: string) {
    setEditorOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["products"] });
    if (createdId) {
      await router.navigate({ to: "/admin/products/$productId", params: { productId: createdId } });
    }
  }

  async function remove() {
    if (!removing || deleteLock.current) return false;
    deleteLock.current = true;
    setDeleting(true);
    try {
      const result = await deleteProduct({ data: { id: removing.id } });
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(`Produto «${removing.name}» eliminado.`);
      setSelectedIds((current) => current.filter((id) => id !== removing.id));
      if (data?.ok && data.rows.length === 1 && list.page > 1) list.setPage(list.page - 1);
      await queryClient.invalidateQueries({ queryKey: ["products"] });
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
          const result = await deleteProduct({ data: { id } });
          if (result.ok) removedCount += 1;
          else failedIds.push(id);
        } catch {
          failedIds.push(id);
        }
      }

      setSelectedIds(failedIds);
      if (removedCount > 0) {
        toast.success(
          removedCount === 1 ? "1 produto eliminado." : `${removedCount} produtos eliminados.`,
        );
      }
      if (failedIds.length > 0) {
        toast.error(
          `${failedIds.length} produto(s) não eliminado(s). Só os rascunhos podem ser eliminados; arquive os restantes na respetiva ficha.`,
        );
      }
      if (data?.ok && removedCount > 0) {
        const lastPage = Math.max(1, Math.ceil((data.total - removedCount) / PAGE_SIZE));
        if (list.page > lastPage) list.setPage(lastPage);
      }
      if (removedCount === 0) return false;
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      return true;
    } finally {
      bulkDeleteLock.current = false;
      setDeleting(false);
    }
  }

  function rowActions(product: ProductListItem): DataTableAction<ProductListItem>[] {
    const actions: DataTableAction<ProductListItem>[] = [];
    if (can(auth, "products.update")) {
      actions.push({
        id: "edit",
        label: "Editar",
        icon: Pencil,
        onSelect: (item) =>
          void router.navigate({
            to: "/admin/products/$productId",
            params: { productId: item.id },
          }),
      });
    }
    if (can(auth, "products.delete") && product.status === "draft") {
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

  const columns: DataTableColumn<ProductListItem>[] = [
    {
      id: "name",
      label: "Produto",
      cell: (product) => (
        <div className="flex min-w-56 items-center gap-3">
          <MediaThumb url={thumbOf(product.id)} alt="" className="size-12 shrink-0 rounded-md" />
          <div className="min-w-0">
            <Link
              to="/admin/products/$productId"
              params={{ productId: product.id }}
              className="font-medium text-azul underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {product.name}
            </Link>
            {product.description ? (
              <p className="mt-1 max-w-md truncate text-sm text-muted-foreground">
                {product.description}
              </p>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      id: "category",
      label: "Categoria",
      cell: (product) => product.category?.name ?? "—",
    },
    {
      id: "collection",
      label: "Coleção",
      cell: (product) => product.collection?.name ?? "—",
    },
    {
      id: "offer",
      label: "Oferta",
      cell: (product) => offerLabels[product.offer],
    },
    {
      id: "variants",
      label: "Variações",
      cell: (product) =>
        product.variantCount === null
          ? "—"
          : product.variantCount === 1
            ? "1 variação"
            : `${product.variantCount} variações`,
    },
    {
      id: "price",
      label: "Preço",
      cell: (product) => priceText(product.priceRange),
    },
    {
      id: "status",
      label: "Estado",
      cell: (product) =>
        product.status === "active" ? (
          <ActiveStatusBadge status="active" label={productStatusLabels.active} />
        ) : (
          <Badge variant="outline">{productStatusLabels[product.status]}</Badge>
        ),
    },
  ];

  const canDelete = can(auth, "products.delete");
  const canCreate = can(auth, "products.create");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produtos"
        description="As fichas do que vende. Os preços e os SKUs ficam nas variações de cada produto."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Produtos" }]}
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
                  Novo produto
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      <ListToolbar<Tab>
        tabs={[
          { value: "all", label: "Todos" },
          { value: "draft", label: "Rascunho" },
          { value: "active", label: "Ativos" },
          { value: "archived", label: "Arquivados" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome ou SKU"
        extra={
          <FilterPopover
            groups={[
              {
                id: "category",
                label: "Categoria",
                value: categoryId,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as categorias" },
                  ...(filters?.ok ? filters.categories : []).map((item) => ({
                    value: item.id,
                    label: item.name,
                  })),
                ],
                onChange: (value) => {
                  setCategoryId(value);
                  list.setPage(1);
                },
              },
              {
                id: "collection",
                label: "Coleção",
                value: collectionId,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Todas as coleções" },
                  ...(filters?.ok ? filters.collections : []).map((item) => ({
                    value: item.id,
                    label: item.name,
                  })),
                ],
                onChange: (value) => {
                  setCollectionId(value);
                  list.setPage(1);
                },
              },
              {
                id: "offer",
                label: "Oferta",
                value: offer,
                defaultValue: ALL,
                options: [
                  { value: ALL, label: "Toda a oferta" },
                  ...(Object.keys(offerLabels) as Offer[]).map((item) => ({
                    value: item,
                    label: offerLabels[item],
                  })),
                ],
                onChange: (value) => {
                  setOffer(value);
                  list.setPage(1);
                },
              },
            ]}
          />
        }
      />

      <DataTable
        caption="Produtos do catálogo"
        columns={columns}
        rows={data?.ok ? data.rows : []}
        rowKey={(product) => product.id}
        rowLabel={(product) => product.name}
        {...(can(auth, "products.update") || canDelete ? { actions: rowActions } : {})}
        {...(canDelete
          ? { selection: { selectedIds, onChange: setSelectedIds, disabled: deleting } }
          : {})}
        loading={isLoading}
        refreshing={isFetching || deleting}
        error={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        empty={
          <EmptyState
            icon={Package}
            title={list.debouncedSearch ? "Nenhum resultado" : "Ainda não há produtos"}
            description={
              list.debouncedSearch
                ? "Tente outro nome ou SKU, ou altere os filtros."
                : "Crie um produto e depois as suas variações."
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
            <SheetTitle>Novo produto</SheetTitle>
            <SheetDescription>
              O produto nasce como rascunho. Depois acrescente as variações com SKU e preço.
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            {editorOpen ? (
              formOptions?.ok ? (
                formOptions.categories.length === 0 ? (
                  <EmptyState
                    title="Ainda não há categorias ativas"
                    description="Crie uma categoria antes de criar o primeiro produto."
                  />
                ) : (
                  <ProductForm
                    id="product-editor-form"
                    categories={formOptions.categories}
                    collections={formOptions.collections}
                    onSaved={saved}
                    onStateChange={setFormState}
                  />
                )
              ) : formOptions ? (
                <EmptyState
                  title="Não foi possível carregar o formulário"
                  description={formOptions.message}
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
                form="product-editor-form"
                disabled={formState.busy || !formOptions?.ok}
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
        title="Eliminar produto?"
        description={`O produto «${removing?.name ?? ""}» será eliminado. Só é possível eliminar produtos em rascunho; os restantes devem ser arquivados.`}
        confirmLabel="Eliminar produto"
        destructive
        busy={deleting}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title="Eliminar produtos selecionados?"
        description={
          <p>
            Serão processados {selectedIds.length} produtos. Só os rascunhos são eliminados; os
            restantes continuam selecionados para que possa arquivá-los na respetiva ficha.
          </p>
        }
        confirmLabel="Eliminar selecionados"
        destructive
        busy={deleting}
        onConfirm={removeSelected}
      />
    </div>
  );
}

/** Compact select used for the list filters. */
function FilterSelect({
  label,
  all,
  value,
  onChange,
  options,
}: {
  label: string;
  all: string;
  value: string;
  onChange: (value: string) => void;
  options: { id: string; name: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full sm:w-44" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
