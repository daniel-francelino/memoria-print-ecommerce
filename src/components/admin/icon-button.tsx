import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Icon-only button whose label shows in a tooltip and is read out as its accessible name. */
export function IconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
  destructive = false,
  variant = "ghost",
  delayDuration = 250,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean | undefined;
  /** Tints the icon with the destructive colour (delete, remove). */
  destructive?: boolean;
  variant?: ComponentProps<typeof Button>["variant"];
  delayDuration?: number;
}) {
  return (
    <TooltipProvider delayDuration={delayDuration}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={variant}
            size="icon"
            aria-label={label}
            disabled={disabled}
            className={cn(destructive && "text-destructive hover:text-destructive")}
            onClick={onClick}
          >
            <Icon aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
