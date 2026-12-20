import { Info } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";

export function InfoTip({ label }: { label: string }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className="-mx-2.5 -my-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full align-middle text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Info className="size-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
