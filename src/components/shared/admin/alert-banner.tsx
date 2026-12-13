import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/shared/utils";

type AlertBannerVariant = "warning" | "error" | "info";
type AlertBannerRole = "alert" | "status" | "note";

const ICONS: Record<AlertBannerVariant, LucideIcon> = {
  warning: TriangleAlert,
  error: CircleAlert,
  info: Info,
};

const ACCENTS: Record<AlertBannerVariant, string> = {
  warning: "border-destructive/50",
  error: "border-destructive",
  info: "border-border",
};

const ICON_ACCENTS: Record<AlertBannerVariant, string> = {
  warning: "text-destructive",
  error: "text-destructive",
  info: "text-muted-foreground",
};

export function AlertBanner({
  variant,
  title,
  children,
  action,
  role,
}: {
  variant: AlertBannerVariant;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  role?: AlertBannerRole;
}) {
  const Icon = ICONS[variant];
  return (
    <div
      role={role ?? (variant === "error" ? "alert" : "status")}
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-lg border bg-card p-3 text-sm",
        ACCENTS[variant],
      )}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", ICON_ACCENTS[variant])} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-medium text-foreground">{title}</p> : null}
        {children ? <div className="text-foreground">{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
