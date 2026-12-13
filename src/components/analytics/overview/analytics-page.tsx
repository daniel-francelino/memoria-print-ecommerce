import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/shared/admin/page-header";
import { SectionCard } from "@/components/shared/admin/section-card";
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
  BREADCRUMB_GROUP,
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

function Notices() {
  const query = useQuery({
    queryKey: [QueryKey.ShopRenderStatus],
    queryFn: () => getRenderStatus(),
  });
  const failed = query.isError || (query.data !== undefined && !query.data.ok);
  const off = query.data?.ok === true && !query.data.status.enabled;
  return (
    <div className="space-y-2">
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {NOTICE_STATUS_ERROR}
        </p>
      ) : null}
      {off ? (
        <div role="status" className="rounded-lg border border-destructive/50 p-3 text-sm">
          <p className="font-medium">{NOTICE_OFF_TITLE}</p>
          <p className="text-muted-foreground">{NOTICE_OFF_TEXT}</p>
        </div>
      ) : null}
      <div role="note" className="rounded-lg border border-border p-3 text-sm">
        <p className="font-medium">{NOTICE_LOWER_BOUND_TITLE}</p>
        <p className="text-muted-foreground">{NOTICE_LOWER_BOUND_TEXT}</p>
      </div>
    </div>
  );
}

export function AnalyticsPage() {
  const [days, setDays] = useState<number>(DEFAULT_ANALYTICS_DAYS);
  return (
    <div className="space-y-6">
      <PageHeader
        title={PAGE_TITLE}
        description={PAGE_DESCRIPTION}
        breadcrumbs={[{ label: BREADCRUMB_GROUP }, { label: PAGE_TITLE }]}
      />
      <Notices />
      <div className="space-y-1.5 sm:max-w-xs">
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
        <p className="text-xs text-muted-foreground">{PERIOD_NOTE}</p>
      </div>
      <Tabs defaultValue={TabValue.Traffic}>
        <div className="overflow-x-auto">
          <TabsList>
            <TabsTrigger value={TabValue.Traffic}>{TAB_TRAFFIC}</TabsTrigger>
            <TabsTrigger value={TabValue.Countries}>{TAB_COUNTRIES}</TabsTrigger>
            <TabsTrigger value={TabValue.Sources}>{TAB_SOURCES}</TabsTrigger>
            <TabsTrigger value={TabValue.Funnel}>{TAB_FUNNEL}</TabsTrigger>
            <TabsTrigger value={TabValue.Items}>{TAB_ITEMS}</TabsTrigger>
            <TabsTrigger value={TabValue.Crawlers}>{TAB_CRAWLERS}</TabsTrigger>
            <TabsTrigger value={TabValue.Client}>{TAB_CLIENT}</TabsTrigger>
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
          <p className="mb-3 text-xs text-muted-foreground">{FUNNEL_NOTE}</p>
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
      <SectionCard title={UNKNOWN_TITLE}>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {UNKNOWN_ITEMS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
