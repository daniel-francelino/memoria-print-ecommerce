import { type LucideIcon, Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Section = ({
  title,
  icon: Icon,
  tip,
  children,
  action,
}: {
  title: string;
  icon: LucideIcon;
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
