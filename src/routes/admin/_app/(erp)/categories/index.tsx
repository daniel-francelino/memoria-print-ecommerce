import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Shapes } from "lucide-react";
import { DataTable } from "@/components/shared/admin/data-table";
import { DeleteRecordDialogs } from "@/components/shared/admin/delete-record-dialogs";
import { EditorSheet } from "@/components/shared/admin/editor-sheet";
import { ListHeaderActions } from "@/components/shared/admin/list-header-actions";
import { ListToolbar } from "@/components/shared/admin/list-content";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import {
  CATEGORY_PAGE_SIZE,
  categoryColumns,
  categoryTabs,
  type CategoryTab,
} from "@/components/erp/catalog/category-columns";
import { CategoryForm } from "@/components/erp/catalog/category-form";
import { Button } from "@/components/shared/ui/button";
import { useDeleteRecords } from "@/hooks/shared/use-delete-records";
import { useEditorSheet } from "@/hooks/shared/use-editor-sheet";
import { useListState } from "@/hooks/shared/use-list-state";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteCategory, listCategories } from "@/lib/erp/catalog/categories.functions";
import type { Category } from "@/lib/erp/catalog/types";
import { sortRequest } from "@/lib/shared/list-sort";
import { listTableProps, rowActionsFor } from "@/lib/shared/list-table";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(erp)/categories/")({
  head: adminHead("Categorias"),
  beforeLoad: ({ context }) => requireAction(context, Action.Categories.View),
  component: CategoriesPage,
});

function CategoriesPage() {
  const router = useRouter();
  const auth = useAuth();
  const canDelete = can(auth, Action.Categories.Delete);

  const list = useListState<CategoryTab>("active");
  const sheet = useEditorSheet<Category>([QueryKey.Categories]);

  const query = useQuery({
    queryKey: [QueryKey.Categories, list.status, list.debouncedSearch, list.page, list.sort],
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
    queryKey: [QueryKey.Categories],
    deleteRecord: (id) => deleteCategory({ data: { id } }),
    list: { ...list, pageSize: CATEGORY_PAGE_SIZE, total: table.pagination.total },
    messages: {
      removed: (category) => `Categoria «${category.name}» excluída.`,
      removedMany: (count) =>
        count === 1 ? "1 categoria excluída." : `${count} categorias excluídas.`,
      failed: "Não foi possível excluir. Verifique sua conexão e tente novamente.",
      failedMany: (count) =>
        `${count} categoria(s) não excluída(s). Categorias associadas a produtos precisam ser inativadas.`,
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
            canCreate={can(auth, Action.Categories.Create)}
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
        columns={categoryColumns(can(auth, Action.Products.View))}
        rowKey={(category) => category.id}
        rowLabel={(category) => category.name}
        actions={rowActionsFor<Category>({
          onEdit: can(auth, Action.Categories.Update)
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
                Gerenciar atributos e opções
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
          title: "Excluir categoria?",
          confirmLabel: "Excluir categoria",
          description: (category) =>
            `A categoria «${category.name}» e os seus atributos serão excluídos. Categorias usadas por produtos não podem ser excluídas; nesse caso, inative a categoria na sua ficha.`,
        }}
        bulk={{
          title: "Excluir categorias selecionadas?",
          confirmLabel: "Excluir selecionadas",
          description: (count) => (
            <p>
              Serão processadas {count} categorias. As que estiverem associadas a produtos não serão
              excluídas e continuarão selecionadas para que possa inativá-las na respectiva ficha.
            </p>
          ),
        }}
      />
    </div>
  );
}
