import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { ShopFunnelPanel } from "@/components/analytics/overview/shop-funnel-panel";
import {
  ABOUT_TITLE,
  BREADCRUMB_GROUP,
  ESTIMATE_LABEL,
  FUNNEL_FIXED_CHIP,
  FUNNEL_NOTE,
  NOTICE_LOWER_BOUND_TEXT,
  NOTICE_LOWER_BOUND_TITLE,
  NOTICE_OFF_TEXT,
  NOTICE_OFF_TITLE,
  NOTICE_STATUS_ERROR,
  PAGE_DESCRIPTION,
  PAGE_TITLE,
  PERIOD_LABEL,
  PERIOD_NOTE,
  SECTION_LABEL,
  TAB_CLIENT,
  TAB_COUNTRIES,
  TAB_CRAWLERS,
  TAB_FUNNEL,
  TAB_ITEMS,
  TAB_SOURCES,
  TAB_TRAFFIC,
  UNKNOWN_ITEMS,
  UNKNOWN_TITLE,
  periodOptionLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { getRenderStatus } from "@/lib/analytics/overview/traffic.functions";
import {
  ANALYTICS_PERIOD_DAYS,
  DEFAULT_ANALYTICS_DAYS,
} from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { ClientEventsTab } from "./client-events-tab";
import { CountriesTab } from "./countries-tab";
import { CrawlersTab } from "./crawlers-tab";
import { ItemsTab } from "./items-tab";
import { SourcesTab } from "./sources-tab";
import { TrafficTab } from "./traffic-tab";

const TabValue = {
  Traffic: "traffic",
  Sources: "sources",
  Funnel: "funnel",
  Items: "items",
  Crawlers: "crawlers",
  Countries: "countries",
  Client: "client",
} as const;

const PERIOD_ID = "analytics-period";
const SECTION_ID = "analytics-section";
const ABOUT_ID = "analytics-about";

const SECTIONS = [
  { value: TabValue.Traffic, label: TAB_TRAFFIC },
  { value: TabValue.Countries, label: TAB_COUNTRIES },
  { value: TabValue.Sources, label: TAB_SOURCES },
  { value: TabValue.Funnel, label: TAB_FUNNEL },
  { value: TabValue.Items, label: TAB_ITEMS },
  { value: TabValue.Crawlers, label: TAB_CRAWLERS },
  { value: TabValue.Client, label: TAB_CLIENT },
];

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

export function AnalyticsPage() {
  const [days, setDays] = useState<number>(DEFAULT_ANALYTICS_DAYS);
  const [section, setSection] = useState<string>(TabValue.Traffic);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current
      ?.querySelector('[data-state="active"]')
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [section]);
  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_TITLE}
        description={PAGE_DESCRIPTION}
        breadcrumbs={[{ label: BREADCRUMB_GROUP }, { label: PAGE_TITLE }]}
      />
      <Collapsible className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
            <Label htmlFor={PERIOD_ID}>{PERIOD_LABEL}</Label>
            <Select value={String(days)} onValueChange={(value) => setDays(Number(value))}>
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
          <CollapsibleTrigger asChild>
            <Button type="button" variant="outline" aria-controls={ABOUT_ID}>
              {ABOUT_TITLE}
              <ChevronDown aria-hidden />
            </Button>
          </CollapsibleTrigger>
        </div>
        <p className="text-xs text-muted-foreground">{PERIOD_NOTE}</p>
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
      <Tabs value={section} onValueChange={setSection}>
        <div className="space-y-1.5 lg:hidden">
          <Label htmlFor={SECTION_ID}>{SECTION_LABEL}</Label>
          <Select value={section} onValueChange={setSection}>
            <SelectTrigger id={SECTION_ID}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SECTIONS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div
          ref={listRef}
          className="hidden snap-x overflow-x-auto border-b border-border lg:block"
        >
          <TabsList>
            {SECTIONS.map((entry) => (
              <TabsTrigger key={entry.value} value={entry.value} className="snap-start">
                {entry.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value={TabValue.Traffic}>
          <TrafficTab days={days} />
        </TabsContent>
        <TabsContent value={TabValue.Countries}>
          <CountriesTab days={days} />
        </TabsContent>
        <TabsContent value={TabValue.Sources}>
          <SourcesTab days={days} />
        </TabsContent>
        <TabsContent value={TabValue.Funnel}>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">
              {FUNNEL_FIXED_CHIP}
            </span>
            <p className="text-xs text-muted-foreground">{FUNNEL_NOTE}</p>
          </div>
          <ShopFunnelPanel />
        </TabsContent>
        <TabsContent value={TabValue.Items}>
          <ItemsTab days={days} />
        </TabsContent>
        <TabsContent value={TabValue.Crawlers}>
          <CrawlersTab days={days} />
        </TabsContent>
        <TabsContent value={TabValue.Client}>
          <ClientEventsTab days={days} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
