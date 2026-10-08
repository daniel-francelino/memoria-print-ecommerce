import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Shapes } from "lucide-react";

import { DataTable } from "@/components/admin/data-table";
import { DeleteRecordDialogs } from "@/components/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/admin/editor-sheet";
import { ListHeaderActions } from "@/components/admin/list-header-actions";
import { ListToolbar } from "@/components/admin/list-content";
import { PageHeader } from "@/components/admin/page-header";
import { SearchableEmptyState } from "@/components/admin/searchable-empty-state";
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
import { sortRequest } from "@/lib/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/list-table";

export const Route = createFileRoute("/admin/_app/categories/")({
  head: adminHead("Categorias"),
  beforeLoad: ({ context }) => requireAction(context, "categories.view"),
  component: CategoriesPage,
});

function CategoriesPage() {
  const router = useRouter();
  const auth = useAuth();
  const canDelete = can(auth, "categories.delete");

  const list = useListState<CategoryTab>("active");
  const sheet = useEditorSheet<Category>(["categories"]);

  const query = useQuery({
    queryKey: ["categories", list.status, list.debouncedSearch, list.page, list.sort],
    queryFn: () =>
      listCategories({
        data: {
          page: list.page,
          pageSize: CATEGORY_PAGE_SIZE,
          status: list.status,
          search: list.debouncedSearch || undefined,
          ...sortRequest(list.sort),
        },
      }),
    placeholderData: keepPreviousData,
  });
  const table = listTableProps({ query, list, pageSize: CATEGORY_PAGE_SIZE });

  const records = useDeleteRecords<Category>({
    queryKey: ["categories"],
    deleteRecord: (id) => deleteCategory({ data: { id } }),
    list: { ...list, pageSize: CATEGORY_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (category) => `Categoria «${category.name}» eliminada.`,
      removedMany: (count) =>
        count === 1 ? "1 categoria eliminada." : `${count} categorias eliminadas.`,
      failed: "Não foi possível eliminar. Verifique a ligação e tente novamente.",
      failedMany: (count) =>
        `${count} categoria(s) não eliminada(s). Categorias associadas a produtos têm de ser inativadas.`,
    },
  });

  const editing = sheet.editor?.item;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categorias"
        description="Os tipos de objeto que vende e as opções que os distinguem (tamanho, cor, papel…)."
        breadcrumbs={[{ label: "Catálogo" }, { label: "Categorias" }]}
        actions={
          <ListHeaderActions
            createLabel="Nova categoria"
            canCreate={can(auth, "categories.create")}
            onCreate={() => sheet.open()}
            canDelete={canDelete}
            selectedCount={records.selectedIds.length}
            deleting={records.deleting}
            onDeleteSelected={() => records.setConfirmBulk(true)}
          />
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
        {...table}
        refreshing={table.refreshing || records.deleting}
        caption="Categorias do catálogo"
        columns={categoryColumns(can(auth, "products.view"))}
        rowKey={(category) => category.id}
        rowLabel={(category) => category.name}
        actions={rowActionsFor<Category>({
          onEdit: can(auth, "categories.update")
            ? (category) =>
                void router.navigate({
                  to: "/admin/categories/$categoryId",
                  params: { categoryId: category.id },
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
            icon={Shapes}
            search={list.debouncedSearch}
            onClearSearch={() => list.setSearch("")}
            emptyTitle={
              list.status === "inactive" ? "Não há categorias inativas" : "Ainda não há categorias"
            }
            emptyDescription="Crie uma categoria para começar a organizar os produtos."
          />
        }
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

      <DeleteRecordDialogs
        records={records}
        single={{
          title: "Eliminar categoria?",
          confirmLabel: "Eliminar categoria",
          description: (category) =>
            `A categoria «${category.name}» e os seus atributos serão eliminados. Categorias utilizadas por produtos não podem ser eliminadas; nesse caso, inative a categoria na sua ficha.`,
        }}
        bulk={{
          title: "Eliminar categorias selecionadas?",
          confirmLabel: "Eliminar selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} categorias. As que estiverem associadas a produtos não serão
              eliminadas e continuarão selecionadas para que possa inativá-las na respetiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
