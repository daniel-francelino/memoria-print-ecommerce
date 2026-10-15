import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { Failure } from "@/lib/shared/server-utils";

type Outcome = { ok: true } | Failure;

/**
 * Deleting rows of a paginated list, one by one (with a confirmation) or in bulk from the
 * selection. Keeps the selection in sync, steps back a page when the last row of it goes and
 * refreshes the list queries.
 */
export function useDeleteRecords<T extends { id: string }>({
  queryKey,
  deleteRecord,
  list,
  messages,
}: {
  queryKey: readonly unknown[];
  deleteRecord: (id: string) => Promise<Outcome>;
  list: { page: number; pageSize: number; total: number; setPage: (page: number) => void };
  messages: {
    removed: (item: T) => string;
    removedMany: (count: number) => string;
    failed: string;
    failedMany: (count: number) => string;
  };
}) {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<T | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const lock = useRef(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  /** After `count` rows were removed, make sure the current page still exists. */
  function clampPage(count: number) {
    const lastPage = Math.max(1, Math.ceil((list.total - count) / list.pageSize));
    if (list.page > lastPage) list.setPage(lastPage);
  }

  async function remove() {
    if (!removing || lock.current) return false;
    lock.current = true;
    setDeleting(true);
    try {
      const result = await deleteRecord(removing.id);
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(messages.removed(removing));
      setSelectedIds((current) => current.filter((id) => id !== removing.id));
      clampPage(1);
      await refresh();
      return true;
    } catch {
      toast.error(messages.failed);
      return false;
    } finally {
      lock.current = false;
      setDeleting(false);
    }
  }

  async function removeSelected() {
    if (selectedIds.length === 0 || lock.current) return false;
    lock.current = true;
    setDeleting(true);
    const failedIds: string[] = [];
    let removedCount = 0;
    try {
      for (const id of selectedIds) {
        try {
          const result = await deleteRecord(id);
          if (result.ok) removedCount += 1;
          else failedIds.push(id);
        } catch {
          failedIds.push(id);
        }
      }

      // Rows that could not be deleted stay selected, so the user can deal with them.
      setSelectedIds(failedIds);
      if (removedCount > 0) toast.success(messages.removedMany(removedCount));
      if (failedIds.length > 0) toast.error(messages.failedMany(failedIds.length));
      if (removedCount === 0) return false;
      clampPage(removedCount);
      await refresh();
      return true;
    } finally {
      lock.current = false;
      setDeleting(false);
    }
  }

  return {
    removing,
    setRemoving,
    selectedIds,
    setSelectedIds,
    confirmBulk,
    setConfirmBulk,
    deleting,
    remove,
    removeSelected,
  };
}

export type DeleteRecords<T extends { id: string }> = ReturnType<typeof useDeleteRecords<T>>;
