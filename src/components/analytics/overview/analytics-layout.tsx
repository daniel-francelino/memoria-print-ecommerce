import { Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Info, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/shared/ui/collapsible";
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
  NOTICE_LOWER_BOUND_LEAD,
  NOTICE_LOWER_BOUND_TAIL,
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
import { NOTICE_DISMISS_LABEL, NOTICE_LEARN_MORE } from "@/lib/analytics/overview/shell-texts";
import { LOWER_BOUND_DISMISS_KEY, useSessionDismiss } from "./session-dismiss";
import { useAnalyticsDays, useSetAnalyticsDays } from "./use-analytics-days";

const PERIOD_ID = "analytics-period";
const ABOUT_ID = "analytics-about";

function LowerBoundNotice({ onLearnMore }: { onLearnMore: () => void }) {
  const [dismissed, dismiss] = useSessionDismiss(LOWER_BOUND_DISMISS_KEY);
  if (dismissed) return null;
  return (
    <div
      role="note"
      className="flex min-h-12 items-center gap-3 rounded-xl border border-amarelo/50 bg-amarelo/20 pr-1 pl-4 text-sm text-foreground"
    >
      <Info className="size-[18px] shrink-0" aria-hidden="true" />
      <p className="flex-1 py-2">
        {NOTICE_LOWER_BOUND_LEAD}{" "}
        <strong className="font-semibold">{NOTICE_LOWER_BOUND_TITLE}</strong>
        {NOTICE_LOWER_BOUND_TAIL}{" "}
        <button
          type="button"
          onClick={onLearnMore}
          className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
        >
          {NOTICE_LEARN_MORE}
        </button>
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-11 shrink-0"
        aria-label={NOTICE_DISMISS_LABEL}
        onClick={dismiss}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

function Notices({ onLearnMore }: { onLearnMore: () => void }) {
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
      <LowerBoundNotice onLearnMore={onLearnMore} />
    </div>
  );
}

function PeriodSelect() {
  const days = useAnalyticsDays();
  const setDays = useSetAnalyticsDays();
  return (
    <div className="w-full min-w-0 sm:w-56">
      <Label htmlFor={PERIOD_ID} className="sr-only">
        {PERIOD_LABEL}
      </Label>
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
  aboutExtra = [],
  children,
}: {
  title: string;
  description: string;
  showPeriod?: boolean;
  aboutExtra?: readonly string[];
  children: ReactNode;
}) {
  const [aboutOpen, setAboutOpen] = useState(false);
  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={[{ label: BREADCRUMB_GROUP }, { label: title }]}
        actions={
          <>
            {showPeriod ? <PeriodSelect /> : null}
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              aria-expanded={aboutOpen}
              aria-controls={ABOUT_ID}
              onClick={() => setAboutOpen((open) => !open)}
            >
              {ABOUT_TITLE}
              <ChevronDown aria-hidden className={aboutOpen ? "rotate-180" : undefined} />
            </Button>
          </>
        }
      />
      {showPeriod ? (
        <p className="text-right text-xs text-muted-foreground">{PERIOD_NOTE}</p>
      ) : null}
      <Collapsible open={aboutOpen} onOpenChange={setAboutOpen}>
        <CollapsibleContent id={ABOUT_ID} forceMount className="data-[state=closed]:hidden">
          <SectionCard title={UNKNOWN_TITLE}>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {[...UNKNOWN_ITEMS, ...aboutExtra].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{ESTIMATE_LABEL}</p>
          </SectionCard>
        </CollapsibleContent>
      </Collapsible>
      <Notices onLearnMore={() => setAboutOpen(true)} />
      {children}
    </div>
  );
}
