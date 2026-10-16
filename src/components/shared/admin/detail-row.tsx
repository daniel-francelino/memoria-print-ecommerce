import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/shared/utils";

type Emphasis = "normal" | "strong" | "warn";

export function DetailRow({
  label,
  value,
  hint,
  icon: Icon,
  emphasis = "normal",
  layout = "inline",
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: string | undefined;
  icon?: LucideIcon | undefined;
  emphasis?: Emphasis;
  layout?: "inline" | "stacked";
  className?: string;
}) {
  if (layout === "stacked") {
    return (
      <div className={className}>
        <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden="true" /> : null}
          {label}
        </dt>
        <dd className={emphasisClass[emphasis]}>{value}</dd>
      </div>
    );
  }
  return (
    <div className={cn("flex items-baseline justify-between gap-3", className)}>
      <dt className="text-muted-foreground">
        {Icon ? (
          <span className="flex items-center gap-2">
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {label}
          </span>
        ) : (
          label
        )}
        {hint ? <span className="block text-xs">{hint}</span> : null}
      </dt>
      <dd className={cn("text-right", emphasisClass[emphasis])}>{value}</dd>
    </div>
  );
}

const emphasisClass: Record<Emphasis, string> = {
  normal: "text-foreground",
  strong: "font-medium text-foreground",
  warn: "font-medium text-terracota-escura",
};
