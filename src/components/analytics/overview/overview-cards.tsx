import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { cn } from "@/lib/shared/utils";
import { FUNNEL_FIXED_CHIP, overviewOpenLabelOf } from "@/lib/analytics/overview/analytics-texts";
import { OVERVIEW_OPEN_ARROW } from "@/lib/analytics/overview/overview-texts";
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
    <span className="w-fit rounded-full border border-border px-2 py-0.5 text-xs font-medium">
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
  wide = false,
  children,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  to: ScreenPath;
  days: AnalyticsPeriodDays;
  fixedPeriod?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <SectionCard
      title={title}
      icon={icon}
      className={cn("flex flex-col", wide && "lg:col-span-2")}
      actions={
        <Button asChild variant="ghost" size="sm" className="min-h-11">
          <Link to={to} search={{ days }} aria-label={overviewOpenLabelOf(title)}>
            {OVERVIEW_OPEN_ARROW}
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
