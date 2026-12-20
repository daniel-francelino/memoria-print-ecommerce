import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/shared/utils";

export type EmptyStateVariant = "card" | "compact";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  variant = "card",
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  variant?: EmptyStateVariant;
}) {
  const compact = variant === "compact";
  return (
    <div
      className={cn(
        "flex flex-col items-center text-center",
        compact
          ? "gap-1.5 px-4 py-6"
          : "gap-2 rounded-2xl border border-dashed border-border bg-card px-6 py-10",
      )}
    >
      {Icon ? (
        <Icon className={cn("text-muted-foreground", compact ? "size-6" : "size-8")} aria-hidden />
      ) : null}
      <p className="font-medium text-foreground">{title}</p>
      {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
