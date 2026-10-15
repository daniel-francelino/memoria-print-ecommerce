import type { UseQueryResult } from "@tanstack/react-query";
import { Copy, Pencil, Trash2 } from "lucide-react";

import type { DataTableAction } from "@/components/shared/admin/data-table";
import { listFailure } from "@/components/shared/admin/list-content";
import type { ListSort } from "@/lib/shared/list-sort";
import type { Failure } from "@/lib/shared/server-utils";

type PageResult<T> = { ok: true; rows: T[]; total: number } | Failure;

/** The `DataTable` props that come straight from a paginated list query. */
export function listTableProps<T>({
  query,
  list,
  pageSize,
  busy = false,
}: {
  query: Pick<UseQueryResult<PageResult<T>>, "data" | "isLoading" | "isFetching" | "refetch">;
  list: {
    page: number;
    setPage: (page: number) => void;
    sort?: ListSort;
    toggleSort?: (key: string) => void;
  };
  pageSize: number;
  /** Something else is changing the list (for example a delete in progress). */
  busy?: boolean;
}) {
  const { data, isLoading, isFetching, refetch } = query;
  return {
    rows: data?.ok ? data.rows : [],
    loading: isLoading,
    refreshing: isFetching || busy,
    error: listFailure(data, isLoading),
    onRetry: () => void refetch(),
    sort: list.toggleSort ? { current: list.sort ?? null, onToggle: list.toggleSort } : undefined,
    pagination: {
      page: list.page,
      pageSize,
      total: data?.ok ? data.total : 0,
      onPageChange: list.setPage,
    },
  };
}

/**
 * Edit / delete row actions. Pass only the handlers the user is allowed to use; with none,
 * the result is `undefined` and the table shows no actions column.
 */
export function rowActionsFor<T>({
  onEdit,
  onClone,
  onDelete,
  deleteBlockedReason,
}: {
  onEdit?: ((row: T) => void) | undefined;
  /** Make a copy of the record (only for lists whose records can be cloned). */
  onClone?: ((row: T) => void) | undefined;
  onDelete?: ((row: T) => void) | undefined;
  /** Why this row cannot be deleted (in use…); the action then shows disabled with the reason. */
  deleteBlockedReason?: (row: T) => string | null | undefined;
}): ((row: T) => DataTableAction<T>[]) | undefined {
  if (!onEdit && !onClone && !onDelete) return undefined;
  return (row) => [
    ...(onEdit ? [{ id: "edit", label: "Editar", icon: Pencil, onSelect: onEdit }] : []),
    ...(onClone ? [{ id: "clone", label: "Clonar", icon: Copy, onSelect: onClone }] : []),
    ...(onDelete
      ? [
          {
            id: "delete",
            label: "Excluir",
            icon: Trash2,
            destructive: true,
            onSelect: onDelete,
            disabledReason: deleteBlockedReason?.(row) ?? undefined,
          },
        ]
      : []),
  ];
}
