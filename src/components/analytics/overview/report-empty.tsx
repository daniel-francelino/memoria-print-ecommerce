import { Inbox, PowerOff, SearchX, ShieldOff, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState, type EmptyStateVariant } from "@/components/shared/admin/empty-state";
import { EMPTY_COPY, ReportEmptyCause } from "@/lib/analytics/overview/states-texts";

const CAUSE_ICON: Record<ReportEmptyCause, LucideIcon> = {
  [ReportEmptyCause.Empty]: Inbox,
  [ReportEmptyCause.TrackingOff]: PowerOff,
  [ReportEmptyCause.NoConsent]: ShieldOff,
  [ReportEmptyCause.Filtered]: SearchX,
};

export function ReportEmpty({
  cause = ReportEmptyCause.Empty,
  icon,
  title,
  description,
  action,
  variant = "card",
}: {
  cause?: ReportEmptyCause;
  icon?: LucideIcon;
  title?: string;
  description?: string;
  action?: ReactNode;
  variant?: EmptyStateVariant;
}) {
  const copy = EMPTY_COPY[cause];
  return (
    <EmptyState
      icon={icon ?? CAUSE_ICON[cause]}
      title={title ?? copy.title}
      description={description ?? copy.description}
      action={action}
      variant={variant}
    />
  );
}
