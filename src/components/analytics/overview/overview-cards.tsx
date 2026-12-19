import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  FUNNEL_FIXED_CHIP,
  OVERVIEW_OPEN,
  overviewOpenLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import type { AnalyticsPeriodDays } from "@/lib/analytics/overview/traffic-types";

export type ScreenPath =
  | "/admin/analytics/traffic"
  | "/admin/analytics/countries"
  | "/admin/analytics/sources"
  | "/admin/analytics/funnel"
  | "/admin/analytics/items"
  | "/admin/analytics/crawlers"
  | "/admin/analytics/consent";

export function FixedPeriodChip() {
  return (
    <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">
      {FUNNEL_FIXED_CHIP}
    </span>
  );
}

export function OverviewCard({
  title,
  description,
  icon,
  to,
  days,
  fixedPeriod = false,
  children,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  to: ScreenPath;
  days: AnalyticsPeriodDays;
  fixedPeriod?: boolean;
  children: ReactNode;
}) {
  return (
    <SectionCard
      title={title}
      icon={icon}
      className="flex flex-col"
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to={to} search={{ days }} aria-label={overviewOpenLabelOf(title)}>
            {OVERVIEW_OPEN}
          </Link>
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{description}</p>
      {fixedPeriod ? <FixedPeriodChip /> : null}
      {children}
    </SectionCard>
  );
}
