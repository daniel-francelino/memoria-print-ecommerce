import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/shared/ui/button";

/** Header buttons of a list: bulk delete (when rows are selected) and create. */
export function ListHeaderActions({
  createLabel,
  canCreate,
  onCreate,
  canDelete,
  selectedCount,
  deleting,
  onDeleteSelected,
}: {
  createLabel: string;
  canCreate: boolean;
  onCreate: () => void;
  canDelete: boolean;
  selectedCount: number;
  deleting: boolean;
  onDeleteSelected: () => void;
}) {
  const showDelete = canDelete && selectedCount > 0;
  if (!canCreate && !showDelete) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showDelete ? (
        <Button variant="destructive" disabled={deleting} onClick={onDeleteSelected}>
          <Trash2 aria-hidden="true" />
          Excluir
        </Button>
      ) : null}
      {canCreate ? (
        <Button onClick={onCreate}>
          <Plus aria-hidden="true" />
          {createLabel}
        </Button>
      ) : null}
    </div>
  );
}
