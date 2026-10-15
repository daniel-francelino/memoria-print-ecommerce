import type { ReactNode } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import type { DeleteRecords } from "@/hooks/shared/use-delete-records";

/** The two confirmations of `useDeleteRecords`: one record, and the selected ones. */
export function DeleteRecordDialogs<T extends { id: string }>({
  records,
  single,
  bulk,
}: {
  records: DeleteRecords<T>;
  single: { title: string; confirmLabel: string; description: (item: T) => ReactNode };
  bulk: { title: string; confirmLabel: string; description: (count: number) => ReactNode };
}) {
  return (
    <>
      <ConfirmDialog
        open={records.removing !== null}
        onOpenChange={(open) => {
          if (!open) records.setRemoving(null);
        }}
        title={single.title}
        description={records.removing ? single.description(records.removing) : null}
        confirmLabel={single.confirmLabel}
        destructive
        busy={records.deleting}
        onConfirm={records.remove}
      />
      <ConfirmDialog
        open={records.confirmBulk}
        onOpenChange={records.setConfirmBulk}
        title={bulk.title}
        description={bulk.description(records.selectedIds.length)}
        confirmLabel={bulk.confirmLabel}
        destructive
        busy={records.deleting}
        onConfirm={records.removeSelected}
      />
    </>
  );
}
