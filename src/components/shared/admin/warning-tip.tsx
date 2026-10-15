import { CircleAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { cn } from "@/lib/shared/utils";

export function WarningTip({
  label,
  tone = "warning",
  children,
  className,
}: {
  label: string;
  tone?: "warning" | "error";
  children?: ReactNode;
  className?: string;
}) {
  const Icon = tone === "error" ? CircleAlert : TriangleAlert;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className={cn(
              "inline-flex size-5 shrink-0 items-center justify-center rounded-full align-middle focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring",
              tone === "error" ? "text-destructive" : "text-amarelo",
              className,
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">{children ?? label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
