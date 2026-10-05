import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Pencil, Plus, Save, Shapes, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import {
  DataTable,
  type DataTableAction,
  type DataTableColumn,
} from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { CategoryForm } from "@/components/catalog/category-form";
import { Button } from "@/components/ui/button";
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
import { adminHead } from "@/lib/auth/head";
import { requireAction } from "@/lib/auth/guards";
import { deleteCategory, listCategories } from "@/lib/catalog/categories.functions";
import { activeStatusLabels, type Category } from "@/lib/catalog/types";
import { useAuth } from "@/lib/auth/use-auth";

export const Route = createFileRoute("/admin/_app/categories/")({
  head: adminHead("Categorias"),
  beforeLoad: ({ context }) => requireAction(context, "categories.view"),
  component: CategoriesPage,
});

const PAGE_SIZE = 10;
type Tab = "active" | "inactive" | "all";
const columns: DataTableColumn<Category>[] = [
  {
    id: "name",
    label: "Categoria",
    cell: (category) => (
      <div className="min-w-40">
        <Link
          to="/admin/categories/$categoryId"
          params={{ categoryId: category.id }}
          className="font-medium text-azul underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {category.name}
        </Link>
        {category.description ? (
          <p className="mt-1 max-w-md whitespace-normal text-sm text-muted-foreground">
            {category.description}
          </p>
        ) : null}
      </div>
    ),
  },
  { id: "attributes", label: "Atributos", cell: (category) => category.attributeCount },
  { id: "products", label: "Produtos", cell: (category) => category.productCount ?? "—" },
  {
    id: "status",
    label: "Estado",
    cell: (category) => (
      <ActiveStatusBadge status={category.status} label={activeStatusLabels[category.status]} />
    ),
  },
];

function CategoriesPage() {
  const router = useRouter();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const list = useListState<Tab>("active");
  const [editor, setEditor] = useState<{ category?: Category } | null>(null);
  const [formState, setFormState] = useState({ dirty: false, busy: false });
  const confirmDiscard = useUnsavedChanges(formState.dirty);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleteLock = useRef(false);
  const bulkDeleteLock = useRef(false);
  const editorTrigger = useRef<HTMLElement | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["categories", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listCategories({
        data: {
          page: list.page,
          pageSize: PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  function openEditor(category?: Category) {
    editorTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFormState({ dirty: false, busy: false });
    setEditor(category ? { category } : {});
  }

  async function closeEditor() {
    if (formState.busy) return;
    if (formState.dirty && !(await confirmDiscard())) return;
    setEditor(null);
  }

  async function saved() {
    setEditor(null);
    await queryClient.invalidateQueries({ queryKey: ["categories"] });
  }

  async function remove() {
    if (!removing || deleteLock.current) return false;
    deleteLock.current = true;
    setDeleting(true);
    try {
      const result = await deleteCategory({ data: { id: removing.id } });
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(`Categoria «${removing.name}» eliminada.`);
      setSelectedIds((current) => current.filter((id) => id !== removing.id));
      if (data?.ok && data.rows.length === 1 && list.page > 1) list.setPage(list.page - 1);
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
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
          const result = await deleteCategory({ data: { id } });
          if (result.ok) removedCount += 1;
          else failedIds.push(id);
        } catch {
          failedIds.push(id);
        }
      }

      setSelectedIds(failedIds);
      if (removedCount > 0) {
        toast.success(
          removedCount === 1 ? "1 categoria eliminada." : `${removedCount} categorias eliminadas.`,
        );
      }
      if (failedIds.length > 0) {
        toast.error(
          `${failedIds.length} categoria(s) não eliminada(s). Categorias associadas a produtos têm de ser inativadas.`,
        );
      }
      if (data?.ok && removedCount > 0) {
        const lastPage = Math.max(1, Math.ceil((data.total - removedCount) / PAGE_SIZE));
        if (list.page > lastPage) list.setPage(lastPage);
      }
      if (removedCount === 0) return false;
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
      return true;
    } finally {
      bulkDeleteLock.current = false;
      setDeleting(false);
    }
  }

  function rowActions(): DataTableAction<Category>[] {
    const actions: DataTableAction<Category>[] = [];
    if (can(auth, "categories.update"))
      actions.push({
        id: "edit",
        label: "Editar",
        icon: Pencil,
        onSelect: (category) =>
          void router.navigate({
            to: "/admin/categories/$categoryId",
            params: { categoryId: category.id },
          }),
      });
    if (can(auth, "categories.delete"))
      actions.push({
        id: "delete",
        label: "Eliminar",
        icon: Trash2,
        destructive: true,
        onSelect: setRemoving,
      });
    return actions;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categorias"
        description="Os tipos de objeto que vende e as opções que os distinguem (tamanho, cor, papel…)."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Categorias" }]}
        actions={
          can(auth, "categories.create") ||
          (selectedIds.length > 0 && can(auth, "categories.delete")) ? (
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && can(auth, "categories.delete") ? (
                <Button
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => setConfirmBulkDelete(true)}
                >
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </Button>
              ) : null}
              {can(auth, "categories.create") ? (
                <Button onClick={() => openEditor()}>
                  <Plus aria-hidden="true" />
                  Nova categoria
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />
      <ListToolbar<Tab>
        tabs={[
          { value: "active", label: "Ativas" },
          { value: "inactive", label: "Inativas" },
          { value: "all", label: "Todas" },
        ]}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome"
      />
      <DataTable
        caption="Categorias do catálogo"
        columns={columns.filter((column) => column.id !== "products" || can(auth, "products.view"))}
        rows={data?.ok ? data.rows : []}
        rowKey={(category) => category.id}
        rowLabel={(category) => category.name}
        selection={
          can(auth, "categories.delete")
            ? {
                selectedIds,
                onChange: setSelectedIds,
                disabled: deleting,
              }
            : undefined
        }
        {...(rowActions().length ? { actions: rowActions } : {})}
        loading={isLoading}
        refreshing={isFetching || deleting}
        error={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        empty={
          <EmptyState
            icon={Shapes}
            title={
              list.debouncedSearch
                ? "Nenhum resultado"
                : list.status === "inactive"
                  ? "Não há categorias inativas"
                  : "Ainda não há categorias"
            }
            description={
              list.debouncedSearch
                ? "Tente outro nome ou altere os filtros."
                : "Crie uma categoria para começar a organizar os produtos."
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
        open={editor !== null}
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
            <SheetTitle>{editor?.category ? "Editar categoria" : "Nova categoria"}</SheetTitle>
            <SheetDescription>
              {editor?.category
                ? "Atualize o nome e a descrição sem sair da lista."
                : "Dê um nome ao tipo de objeto. Depois pode acrescentar atributos e opções na ficha."}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            {editor ? (
              <CategoryForm
                id="category-editor-form"
                key={editor.category?.id ?? "new"}
                {...(editor.category ? { category: editor.category } : {})}
                onSaved={saved}
                onStateChange={setFormState}
              />
            ) : null}
          </div>
          <SheetFooter className="shrink-0 border-t border-border px-6 py-4 sm:justify-between sm:space-x-0">
            <div>
              {editor?.category ? (
                <Button asChild variant="ghost" size="sm" disabled={formState.busy}>
                  <Link
                    to="/admin/categories/$categoryId"
                    params={{ categoryId: editor.category.id }}
                    disabled={formState.busy}
                  >
                    Gerir atributos e opções
                  </Link>
                </Button>
              ) : null}
            </div>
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
                form="category-editor-form"
                disabled={formState.busy || (!!editor?.category && !formState.dirty)}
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
        title="Eliminar categoria?"
        description={`A categoria «${removing?.name ?? ""}» e os seus atributos serão eliminados. Categorias utilizadas por produtos não podem ser eliminadas; nesse caso, inative a categoria na sua ficha.`}
        confirmLabel="Eliminar categoria"
        destructive
        busy={deleting}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title="Eliminar categorias selecionadas?"
        description={
          <p>
            Serão processadas {selectedIds.length} categorias. As que estiverem associadas a
            produtos não serão eliminadas e continuarão selecionadas para que possa inativá-las na
            respetiva ficha.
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
