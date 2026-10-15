import type { LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { IconButton } from "@/components/shared/admin/icon-button";

export type RecordAction = {
  label: string;
  icon: LucideIcon;
  show?: boolean;
  blockedReason?: string | undefined;
  run: () => Promise<boolean>;
  confirm?: { title: string; description: ReactNode; confirmLabel: string; destructive?: boolean };
};

export function RecordActions({ actions, busy }: { actions: RecordAction[]; busy: boolean }) {
  const [pending, setPending] = useState<RecordAction | null>(null);
  const [open, setOpen] = useState(false);
  const visible = actions.filter((action) => action.show !== false);

  return (
    <>
      {visible.map((action) => (
        <IconButton
          key={action.label}
          variant="outline"
          label={action.label}
          icon={action.icon}
          disabled={busy}
          disabledReason={action.blockedReason}
          onClick={() => {
            if (!action.confirm) {
              void action.run();
              return;
            }
            setPending(action);
            setOpen(true);
          }}
        />
      ))}
      {pending?.confirm ? (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          destructive={pending.confirm.destructive ?? false}
          busy={busy}
          title={pending.confirm.title}
          description={pending.confirm.description}
          confirmLabel={pending.confirm.confirmLabel}
          onConfirm={pending.run}
        />
      ) : null}
    </>
  );
}
