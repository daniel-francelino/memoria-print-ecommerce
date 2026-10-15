import type { LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { IconButton } from "@/components/shared/admin/icon-button";

export type RecordAction = {
  label: string;
  icon: LucideIcon;
  /** The action is left out when this is `false` (permissions, current status…). */
  show?: boolean;
  /** Shown disabled, with this reason, instead of working (for example "in use"). */
  blockedReason?: string | undefined;
  /** Resolves to whether it worked; a confirmation dialog stays open until it does. */
  run: () => Promise<boolean>;
  confirm?: { title: string; description: ReactNode; confirmLabel: string; destructive?: boolean };
};

/**
 * Icon buttons of a detail page header (activate, archive, delete…). Actions with a `confirm`
 * ask first, all in one shared dialog.
 */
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
