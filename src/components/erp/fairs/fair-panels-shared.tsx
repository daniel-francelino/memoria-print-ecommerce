import { useRouter } from "@tanstack/react-router";
import { type LucideIcon, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import type { Failure } from "@/lib/shared/server-utils";
import { SectionCard } from "@/components/shared/admin/section-card";

export type Outcome = { ok: true } | Failure;

export function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<Outcome>, success?: string) {
    if (busy) return false;
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    if (success) toast.success(success);
    await router.invalidate();
    return true;
  }
  return { busy, run };
}

export const Section = ({
  title,
  icon: Icon,
  tip,
  children,
  action,
}: {
  title: string;
  icon: LucideIcon;
  /** An explanation that does not need a paragraph of its own. */
  tip?: { label: string; content: ReactNode };
  children: ReactNode;
  action?: ReactNode;
}) => (
  <SectionCard className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <Icon className="size-5 text-argila" aria-hidden="true" />
        {title}
        {tip ? <InfoTip label={tip.label}>{tip.content}</InfoTip> : null}
      </h2>
      {action}
    </div>
    {children}
  </SectionCard>
);

/** The "+" beside the title of a section: it opens the dialog that adds a line. */
export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" size="icon" variant="outline" aria-label={label} onClick={onClick}>
            <Plus aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Takes a line out of a list: only an ×, named for screen readers. */
export function RemoveButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      title="Remover"
      disabled={disabled ?? false}
      onClick={onClick}
    >
      <X aria-hidden="true" />
    </Button>
  );
}
