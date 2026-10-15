import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { cn } from "@/lib/shared/utils";

/** Icon-only button whose label shows in a tooltip and is read out as its accessible name. */
export function IconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
  disabledReason,
  destructive = false,
  variant = "ghost",
  delayDuration = 250,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean | undefined;
  /** Why the action is not available: the button shows disabled and the tooltip says why. */
  disabledReason?: string | undefined;
  /** Tints the icon with the destructive colour (delete, remove). */
  destructive?: boolean;
  variant?: ComponentProps<typeof Button>["variant"];
  delayDuration?: number;
}) {
  const button = (
    <Button
      type="button"
      variant={variant}
      size="icon"
      aria-label={disabledReason ? `${label}. ${disabledReason}` : label}
      disabled={disabled || !!disabledReason}
      className={cn(destructive && "text-destructive hover:text-destructive")}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
    </Button>
  );

  return (
    <TooltipProvider delayDuration={delayDuration}>
      <Tooltip>
        <TooltipTrigger asChild>
          {disabledReason ? (
            // A disabled button gets no hover or focus, so the span carries the tooltip.
            <span tabIndex={0} className="inline-flex rounded-md">
              {button}
            </span>
          ) : (
            button
          )}
        </TooltipTrigger>
        <TooltipContent className="max-w-64">{disabledReason ?? label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
