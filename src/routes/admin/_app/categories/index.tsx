import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable, type DataTableAction } from "@/components/admin/data-table";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListToolbar, listFailure } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { CategoriesEmptyState } from "@/components/catalog/categories-empty-state";
import {
  CATEGORY_PAGE_SIZE,
  categoryColumns,
  categoryTabs,
  type CategoryTab,
} from "@/components/catalog/category-columns";
import { CategoryForm } from "@/components/catalog/category-form";
import { Button } from "@/components/ui/button";
import { useDeleteRecords } from "@/hooks/use-delete-records";
import { useEditorSheet } from "@/hooks/use-editor-sheet";
import { useListState } from "@/hooks/use-list-state";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { deleteCategory, listCategories } from "@/lib/catalog/categories.functions";
import type { Category } from "@/lib/catalog/types";

export const Route = createFileRoute("/admin/_app/categories/")({
  head: adminHead("Categorias"),
  beforeLoad: ({ context }) => requireAction(context, "categories.view"),
  component: CategoriesPage,
});

function CategoriesPage() {
  const router = useRouter();
  const auth = useAuth();
  const canCreate = can(auth, "categories.create");
  const canUpdate = can(auth, "categories.update");
  const canDelete = can(auth, "categories.delete");

  const list = useListState<CategoryTab>("active");
  const sheet = useEditorSheet<Category>(["categories"]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["categories", list.status, list.debouncedSearch, list.page],
    queryFn: () =>
      listCategories({
        data: {
          page: list.page,
          pageSize: CATEGORY_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
        },
      }),
    placeholderData: keepPreviousData,
  });

  const records = useDeleteRecords<Category>({
    queryKey: ["categories"],
    deleteRecord: (id) => deleteCategory({ data: { id } }),
    list: {
      page: list.page,
      pageSize: CATEGORY_PAGE_SIZE,
      total: data?.ok ? data.total : 0,
      setPage: list.setPage,
    },
    messages: {
      removed: (name) => `Categoria «${name}» eliminada.`,
      removedMany: (count) =>
        count === 1 ? "1 categoria eliminada." : `${count} categorias eliminadas.`,
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} categoria(s) não eliminada(s). Categorias associadas a produtos têm de ser inativadas.`,
    },
  });

  const rowActions = (): DataTableAction<Category>[] => [
    ...(canUpdate
      ? [
          {
            id: "edit",
            label: "Editar",
            icon: Pencil,
            onSelect: (category: Category) =>
              void router.navigate({
                to: "/admin/categories/$categoryId",
                params: { categoryId: category.id },
              }),
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            id: "delete",
            label: "Eliminar",
            icon: Trash2,
            destructive: true,
            onSelect: records.setRemoving,
          },
        ]
      : []),
  ];

  const editing = sheet.editor?.item;
  const hasSelection = records.selectedIds.length > 0 && canDelete;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categorias"
        description="Os tipos de objeto que vende e as opções que os distinguem (tamanho, cor, papel…)."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Categorias" }]}
        actions={
          canCreate || hasSelection ? (
            <div className="flex flex-wrap items-center gap-2">
              {hasSelection ? (
                <Button
                  variant="destructive"
                  disabled={records.deleting}
                  onClick={() => records.setConfirmBulk(true)}
                >
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </Button>
              ) : null}
              {canCreate ? (
                <Button onClick={() => sheet.open()}>
                  <Plus aria-hidden="true" />
                  Nova categoria
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />
      <ListToolbar<CategoryTab>
        tabs={categoryTabs}
        status={list.status}
        onStatusChange={list.setStatus}
        search={list.search}
        onSearchChange={list.setSearch}
        placeholder="Pesquisar por nome"
      />
      <DataTable
        caption="Categorias do catálogo"
        columns={categoryColumns(can(auth, "products.view"))}
        rows={data?.ok ? data.rows : []}
        rowKey={(category) => category.id}
        rowLabel={(category) => category.name}
        selection={
          canDelete
            ? {
                selectedIds: records.selectedIds,
                onChange: records.setSelectedIds,
                disabled: records.deleting,
              }
            : undefined
        }
        {...(rowActions().length ? { actions: rowActions } : {})}
        loading={isLoading}
        refreshing={isFetching || records.deleting}
        error={listFailure(data, isLoading)}
        onRetry={() => void refetch()}
        empty={
          <CategoriesEmptyState
            search={list.debouncedSearch}
            status={list.status}
            onClearSearch={() => list.setSearch("")}
          />
        }
        pagination={{
          page: list.page,
          pageSize: CATEGORY_PAGE_SIZE,
          total: data?.ok ? data.total : 0,
          onPageChange: list.setPage,
        }}
      />

      <EditorSheet
        open={sheet.editor !== null}
        onClose={() => void sheet.close()}
        restoreFocus={sheet.restoreFocus}
        title={editing ? "Editar categoria" : "Nova categoria"}
        description={
          editing
            ? "Atualize o nome e a descrição sem sair da lista."
            : "Dê um nome ao tipo de objeto. Depois pode acrescentar atributos e opções na ficha."
        }
        formId="category-editor-form"
        busy={sheet.formState.busy}
        saveDisabled={!!editing && !sheet.formState.dirty}
        footerStart={
          editing ? (
            <Button asChild variant="ghost" size="sm" disabled={sheet.formState.busy}>
              <Link
                to="/admin/categories/$categoryId"
                params={{ categoryId: editing.id }}
                disabled={sheet.formState.busy}
              >
                Gerir atributos e opções
              </Link>
            </Button>
          ) : null
        }
      >
        {sheet.editor ? (
          <CategoryForm
            id="category-editor-form"
            key={editing?.id ?? "new"}
            {...(editing ? { category: editing } : {})}
            onSaved={sheet.saved}
            onStateChange={sheet.setFormState}
          />
        ) : null}
      </EditorSheet>

      <ConfirmDialog
        open={records.removing !== null}
        onOpenChange={(open) => {
          if (!open) records.setRemoving(null);
        }}
        title="Eliminar categoria?"
        description={`A categoria «${records.removing?.name ?? ""}» e os seus atributos serão eliminados. Categorias utilizadas por produtos não podem ser eliminadas; nesse caso, inative a categoria na sua ficha.`}
        confirmLabel="Eliminar categoria"
        destructive
        busy={records.deleting}
        onConfirm={records.remove}
      />
      <ConfirmDialog
        open={records.confirmBulk}
        onOpenChange={records.setConfirmBulk}
        title="Eliminar categorias selecionadas?"
        description={
          <p>
            Serão processadas {records.selectedIds.length} categorias. As que estiverem associadas a
            produtos não serão eliminadas e continuarão selecionadas para que possa inativá-las na
            respetiva ficha.
          </p>
        }
        confirmLabel="Eliminar selecionadas"
        destructive
        busy={records.deleting}
        onConfirm={records.removeSelected}
      />
    </div>
  );
}
