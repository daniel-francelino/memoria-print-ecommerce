import { Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/shared/ui/collapsible";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import {
  ABOUT_TITLE,
  BREADCRUMB_GROUP,
  ESTIMATE_LABEL,
  NOTICE_LOWER_BOUND_TEXT,
  NOTICE_LOWER_BOUND_TITLE,
  NOTICE_OFF_TEXT,
  NOTICE_OFF_TITLE,
  NOTICE_STATUS_ERROR,
  PERIOD_LABEL,
  PERIOD_NOTE,
  UNKNOWN_ITEMS,
  UNKNOWN_TITLE,
  periodOptionLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { getRenderStatus } from "@/lib/analytics/overview/traffic.functions";
import { parsePeriodSearch } from "@/lib/analytics/overview/period-search";
import { ANALYTICS_PERIOD_DAYS } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { useAnalyticsDays, useSetAnalyticsDays } from "./use-analytics-days";

const PERIOD_ID = "analytics-period";
const ABOUT_ID = "analytics-about";

function Notices() {
  const query = useQuery({
    queryKey: [QueryKey.ShopRenderStatus],
    queryFn: () => getRenderStatus(),
  });
  const failed = query.isError || (query.data !== undefined && !query.data.ok);
  const off = query.data?.ok === true && !query.data.status.enabled;
  return (
    <div className="space-y-2">
      {failed ? <AlertBanner variant="error">{NOTICE_STATUS_ERROR}</AlertBanner> : null}
      {off ? (
        <AlertBanner variant="warning" title={NOTICE_OFF_TITLE}>
          {NOTICE_OFF_TEXT}
        </AlertBanner>
      ) : null}
      <AlertBanner variant="info" role="note" title={NOTICE_LOWER_BOUND_TITLE}>
        {NOTICE_LOWER_BOUND_TEXT}
      </AlertBanner>
    </div>
  );
}

function PeriodSelect() {
  const days = useAnalyticsDays();
  const setDays = useSetAnalyticsDays();
  return (
    <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
      <Label htmlFor={PERIOD_ID}>{PERIOD_LABEL}</Label>
      <Select
        value={String(days)}
        onValueChange={(value) => void setDays(parsePeriodSearch({ days: value }).days)}
      >
        <SelectTrigger id={PERIOD_ID}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ANALYTICS_PERIOD_DAYS.map((option) => (
            <SelectItem key={option} value={String(option)}>
              {periodOptionLabelOf(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function AnalyticsLayout() {
  return (
    <div className="space-y-6">
      <Outlet />
    </div>
  );
}

export function AnalyticsScreen({
  title,
  description,
  showPeriod = true,
  children,
}: {
  title: string;
  description: string;
  showPeriod?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={[{ label: BREADCRUMB_GROUP }, { label: title }]}
      />
      <Collapsible className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          {showPeriod ? <PeriodSelect /> : null}
          <CollapsibleTrigger asChild>
            <Button type="button" variant="outline" aria-controls={ABOUT_ID}>
              {ABOUT_TITLE}
              <ChevronDown aria-hidden />
            </Button>
          </CollapsibleTrigger>
        </div>
        {showPeriod ? <p className="text-xs text-muted-foreground">{PERIOD_NOTE}</p> : null}
        <CollapsibleContent id={ABOUT_ID} forceMount className="data-[state=closed]:hidden">
          <SectionCard title={UNKNOWN_TITLE}>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {UNKNOWN_ITEMS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{ESTIMATE_LABEL}</p>
          </SectionCard>
        </CollapsibleContent>
      </Collapsible>
      <Notices />
      {children}
    </div>
  );
}
