import { Link2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/** «Partilhada»: something has an active share link; the tooltip says when it ends. */
export function SharedBadge({
  expiresAt,
  className,
}: {
  expiresAt: string | null;
  className?: string;
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge
            variant="outline"
            className={cn("gap-1 border-azul/40 bg-background/90 text-azul", className)}
          >
            <Link2 className="size-3" aria-hidden="true" />
            Partilhada
          </Badge>
        </TooltipTrigger>
        <TooltipContent>
          {expiresAt
            ? `Tem uma ligação ativa até ${formatDateTime(expiresAt)}.`
            : "Tem uma ligação ativa, sem data de fim."}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
