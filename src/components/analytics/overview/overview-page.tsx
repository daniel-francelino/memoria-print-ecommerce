import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  Bot,
  Funnel,
  Globe,
  Link2,
  Package,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { cellOf } from "@/components/analytics/overview/format";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
import { Button } from "@/components/shared/ui/button";
import {
  BOT_SHARE_LABEL,
  COL_BAG,
  COL_HUMAN,
  COL_PAID,
  COL_STARTED,
  FUNNEL_FIXED_CHIP,
  LOAD_ERROR_FALLBACK,
  REMOVED_ITEM,
  SOURCE_LABEL,
  TAB_CLIENT,
  TAB_COUNTRIES,
  TAB_CRAWLERS,
  TAB_FUNNEL,
  TAB_ITEMS,
  TAB_SOURCES,
  TAB_TRAFFIC,
  overviewItemHintOf,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { NO_VALUE } from "@/lib/analytics/overview/cells";
import { getClientEventsReport } from "@/lib/analytics/overview/client-events.functions";
import {
  dayRowsOf,
  itemsViewOf,
  rankingsOf,
  sourceClassRowsOf,
  trafficSummaryOf,
} from "@/lib/analytics/overview/derive";
import { countryRowsOf, hasKnownCountryOf } from "@/lib/analytics/overview/country-derive";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { funnelRowsOf, funnelTotalOf } from "@/lib/analytics/overview/funnel-types";
import { rateKpisOf } from "./funnel-view";
import {
  OVERVIEW_ALERTS_TITLE,
  OVERVIEW_CONSENT_DESCRIPTION,
  OVERVIEW_COUNTRIES_DESCRIPTION,
  OVERVIEW_COUNTRIES_EMPTY_BODY,
  OVERVIEW_COUNTRIES_EMPTY_TITLE,
  OVERVIEW_COUNTRIES_LIST_LABEL,
  OVERVIEW_CRAWLERS_DESCRIPTION,
  OVERVIEW_COUNTRIES_NO_GEO_BODY,
  OVERVIEW_COUNTRIES_NO_GEO_TITLE,
  OVERVIEW_CONSENT_OFF_BODY,
  OVERVIEW_CONSENT_OFF_TITLE,
  OVERVIEW_CRAWLERS_EMPTY,
  OVERVIEW_CRAWLERS_EMPTY_BODY,
  OVERVIEW_CRAWLERS_EMPTY_TITLE,
  OVERVIEW_DIRECT_NOTE,
  OVERVIEW_FUNNEL_BARS_EMPTY,
  OVERVIEW_FUNNEL_DESCRIPTION,
  OVERVIEW_FUNNEL_EMPTY_BODY,
  OVERVIEW_FUNNEL_EMPTY_TITLE,
  OVERVIEW_ITEMS_DESCRIPTION,
  OVERVIEW_ITEMS_EMPTY,
  OVERVIEW_ITEMS_EMPTY_BODY,
  OVERVIEW_ITEMS_TOP_LABEL,
  OVERVIEW_KPI_HUMANS_HINT,
  OVERVIEW_LOADING,
  OVERVIEW_SECTIONS_LABEL,
  OVERVIEW_SOURCES_DESCRIPTION,
  OVERVIEW_SOURCES_EMPTY,
  OVERVIEW_SOURCES_EMPTY_BODY,
  OVERVIEW_SOURCES_EMPTY_TITLE,
  OVERVIEW_TRAFFIC_DESCRIPTION,
  OVERVIEW_TRAFFIC_EMPTY_BODY,
  OVERVIEW_TRAFFIC_EMPTY_TITLE,
  overviewConsentLineOf,
  overviewCrawlersTotalOf,
} from "@/lib/analytics/overview/overview-texts";
import {
  EMPTY_COPY,
  ReportEmptyCause,
  type StateCopy,
} from "@/lib/analytics/overview/states-texts";
import { TRAFFIC_SERIES_BOTS, TRAFFIC_SERIES_HUMANS } from "@/lib/analytics/overview/traffic-texts";
import {
  getItemsReport,
  getSourcesReport,
  getTrafficReport,
} from "@/lib/analytics/overview/traffic.functions";
import type { AnalyticsPeriodDays, TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import type { Failure } from "@/lib/shared/server-utils";
import { fillMissingDays, type StackSeries } from "./chart-data";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";
import { DayBarsChart } from "./day-bars-chart";
import { OverviewCard } from "./overview-cards";
import {
  botShareKpiOf,
  crawlerBotTotalOf,
  crawlerKindItemsOf,
  funnelBarItemsOf,
  OVERVIEW_CRAWLER_KINDS_LIMIT,
  overviewAlertsOf,
  paidHintOf,
  topCountryLinesOf,
} from "./overview-logic";
import { progressTextOf, rankingProgressOf } from "./items-logic";
import {
  OverviewConsentSkeleton,
  OverviewCountriesSkeleton,
  OverviewCrawlersSkeleton,
  OverviewFunnelSkeleton,
  OverviewItemsSkeleton,
  OverviewSourcesSkeleton,
  OverviewTrafficSkeleton,
} from "./overview-skeleton";
import { RatioBars } from "./ratio-bars";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { useTrackingOff } from "./use-tracking-off";
import { StackedBar } from "./stacked-bar";
import { classBarItemsOf, directBannerOf } from "./sources-logic";
import { eventsTotalOf, eventsTotalTextOf } from "./consent-logic";

const NO_HINT = "";
const HUMANS_KEY = "human";
const BOTS_KEY = "bots";
const SERIES: readonly StackSeries[] = [
  { key: HUMANS_KEY, label: TRAFFIC_SERIES_HUMANS },
  { key: BOTS_KEY, label: TRAFFIC_SERIES_BOTS },
];

type Loaded<T> = { ok: true; report: T };

const useTraffic = (days: AnalyticsPeriodDays) =>
  useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });

const useItems = (days: AnalyticsPeriodDays) =>
  useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });

const useSources = (days: AnalyticsPeriodDays) =>
  useQuery({
    queryKey: [QueryKey.ShopSources, days],
    queryFn: () => getSourcesReport({ data: { days } }),
  });

const useFunnel = (enabled: boolean) =>
  useQuery({
    queryKey: [QueryKey.ShopFunnel],
    queryFn: () => getShopFunnel(),
    enabled,
  });

function CardEmpty({
  icon,
  copy,
  offAware,
}: {
  icon: LucideIcon;
  copy: StateCopy;
  offAware: boolean;
}) {
  const trackingOff = useTrackingOff();
  if (offAware && trackingOff) {
    return <ReportEmpty variant="compact" cause={ReportEmptyCause.TrackingOff} />;
  }
  return (
    <ReportEmpty variant="compact" icon={icon} title={copy.title} description={copy.description} />
  );
}

function CardBody<T>({
  query,
  isEmpty,
  emptyCopy,
  icon,
  skeleton,
  offAware = true,
  children,
}: {
  query: UseQueryResult<Loaded<T> | Failure>;
  isEmpty: (report: T) => boolean;
  emptyCopy: StateCopy | ((report: T) => StateCopy);
  icon: LucideIcon;
  skeleton: ReactNode;
  offAware?: boolean;
  children: (report: T) => ReactNode;
}) {
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      fetching={query.isFetching}
      onRetry={() => void query.refetch()}
      skeleton={skeleton}
    >
      {(report) =>
        isEmpty(report) ? (
          <CardEmpty
            icon={icon}
            copy={typeof emptyCopy === "function" ? emptyCopy(report) : emptyCopy}
            offAware={offAware}
          />
        ) : (
          children(report)
        )
      }
    </ReportBody>
  );
}

function kpiState<T>(query: UseQueryResult<Loaded<T> | Failure>) {
  if (query.isPending) return { hint: OVERVIEW_LOADING, report: null };
  if (query.isError || !query.data || !query.data.ok) {
    return { hint: LOAD_ERROR_FALLBACK, report: null };
  }
  return { hint: NO_VALUE, report: query.data.report };
}

function TrafficKpis({ days }: { days: AnalyticsPeriodDays }) {
  const state = kpiState(useTraffic(days));
  const summary = state.report ? trafficSummaryOf(state.report.rows) : null;
  const share = summary ? botShareKpiOf(summary) : null;
  return (
    <>
      <KpiItem
        label={COL_HUMAN}
        value={summary ? cellOf(summary.human) : NO_VALUE}
        hint={
          state.report
            ? `${OVERVIEW_KPI_HUMANS_HINT}, ${rulesLabelOf(state.report.rule_versions)}`
            : state.hint
        }
      />
      <KpiItem
        label={BOT_SHARE_LABEL}
        value={share ? share.value : NO_VALUE}
        hint={share ? (share.hint ?? NO_HINT) : state.hint}
      />
    </>
  );
}

function FunnelKpis() {
  const auth = useAuth();
  const enabled = can(auth, Action.Shop.View);
  const state = kpiState(useFunnel(enabled));
  if (!enabled) return null;
  const totals = state.report ? funnelTotalOf(funnelRowsOf(state.report.rows)) : null;
  return (
    <>
      <KpiItem
        label={COL_BAG}
        value={totals ? cellOf(totals.addToBag) : NO_VALUE}
        hint={totals ? FUNNEL_FIXED_CHIP : state.hint}
      />
      <KpiItem
        label={COL_PAID}
        value={totals ? cellOf(totals.paid) : NO_VALUE}
        hint={totals ? paidHintOf(FUNNEL_FIXED_CHIP, totals) : state.hint}
      />
    </>
  );
}

function Alerts({ report, days }: { report: TrafficReport; days: AnalyticsPeriodDays }) {
  const alerts = useMemo(() => overviewAlertsOf(report.rows), [report.rows]);
  if (alerts.length === 0) return null;
  return (
    <section aria-label={OVERVIEW_ALERTS_TITLE} className="space-y-2">
      <h2 className="text-sm font-semibold">{OVERVIEW_ALERTS_TITLE}</h2>
      {alerts.map((alert) => {
        const link = alert.link;
        return (
          <AlertBanner
            key={alert.kind}
            variant="warning"
            role="note"
            title={alert.title}
            action={
              link ? (
                <Button asChild variant="outline" size="sm">
                  <Link to={link.to} search={{ days }}>
                    {link.label}
                  </Link>
                </Button>
              ) : undefined
            }
          >
            {alert.body}
          </AlertBanner>
        );
      })}
    </section>
  );
}

function AlertsSection({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  if (!query.data || !query.data.ok) return null;
  return <Alerts report={query.data.report} days={days} />;
}

function TrafficChart({ report }: { report: TrafficReport }) {
  const cells = useMemo(
    () =>
      fillMissingDays(
        dayRowsOf(report.rows).map((row) => ({
          day: row.day,
          values: { [HUMANS_KEY]: row.human, [BOTS_KEY]: row.bots },
        })),
      ),
    [report.rows],
  );
  return <DayBarsChart cells={cells} series={SERIES} mode="absolute" />;
}

function TrafficCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  return (
    <OverviewCard
      title={TAB_TRAFFIC}
      description={OVERVIEW_TRAFFIC_DESCRIPTION}
      icon={Activity}
      to="/admin/analytics/traffic"
      days={days}
      wide
    >
      <CardBody
        query={query}
        icon={Activity}
        emptyCopy={{
          title: OVERVIEW_TRAFFIC_EMPTY_TITLE,
          description: OVERVIEW_TRAFFIC_EMPTY_BODY,
        }}
        skeleton={<OverviewTrafficSkeleton />}
        isEmpty={(report) => trafficSummaryOf(report.rows).total === 0}
      >
        {(report) => <TrafficChart report={report} />}
      </CardBody>
    </OverviewCard>
  );
}

function FunnelCard({ days }: { days: AnalyticsPeriodDays }) {
  const auth = useAuth();
  const enabled = can(auth, Action.Shop.View);
  const query = useFunnel(enabled);
  if (!enabled) return null;
  return (
    <OverviewCard
      title={TAB_FUNNEL}
      description={OVERVIEW_FUNNEL_DESCRIPTION}
      icon={Funnel}
      to="/admin/analytics/funnel"
      days={days}
      fixedPeriod
    >
      <CardBody
        query={query}
        icon={Funnel}
        emptyCopy={{ title: OVERVIEW_FUNNEL_EMPTY_TITLE, description: OVERVIEW_FUNNEL_EMPTY_BODY }}
        offAware={false}
        skeleton={<OverviewFunnelSkeleton title={TAB_FUNNEL} />}
        isEmpty={(report) => report.rows.length === 0}
      >
        {(report) => {
          const total = funnelTotalOf(funnelRowsOf(report.rows));
          return (
            <div className="space-y-3">
              <RatioBars
                items={funnelBarItemsOf(total, {
                  bag: COL_BAG,
                  started: COL_STARTED,
                  paid: COL_PAID,
                })}
                emptyText={OVERVIEW_FUNNEL_BARS_EMPTY}
              />
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                {rateKpisOf(total).map((rate) => (
                  <div key={rate.key} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{rate.label}</dt>
                    <dd className="font-mono tabular-nums">{rate.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        }}
      </CardBody>
    </OverviewCard>
  );
}

function SourcesCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useSources(days);
  return (
    <OverviewCard
      title={TAB_SOURCES}
      description={OVERVIEW_SOURCES_DESCRIPTION}
      icon={Link2}
      to="/admin/analytics/sources"
      days={days}
    >
      <CardBody
        query={query}
        icon={Link2}
        emptyCopy={{
          title: OVERVIEW_SOURCES_EMPTY_TITLE,
          description: OVERVIEW_SOURCES_EMPTY_BODY,
        }}
        skeleton={<OverviewSourcesSkeleton title={TAB_SOURCES} />}
        isEmpty={(report) => sourceClassRowsOf(report.rows).length === 0}
      >
        {(report) => {
          const rows = sourceClassRowsOf(report.rows);
          return (
            <div className="space-y-2">
              <StackedBar
                items={classBarItemsOf(rows, (row) => SOURCE_LABEL[row.source])}
                emptyText={OVERVIEW_SOURCES_EMPTY}
              />
              {directBannerOf(rows) ? (
                <p className="text-xs text-muted-foreground">{OVERVIEW_DIRECT_NOTE}</p>
              ) : null}
            </div>
          );
        }}
      </CardBody>
    </OverviewCard>
  );
}

function CrawlersCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  return (
    <OverviewCard
      title={TAB_CRAWLERS}
      description={OVERVIEW_CRAWLERS_DESCRIPTION}
      icon={Bot}
      to="/admin/analytics/crawlers"
      days={days}
    >
      <CardBody
        query={query}
        icon={Bot}
        emptyCopy={{
          title: OVERVIEW_CRAWLERS_EMPTY_TITLE,
          description: OVERVIEW_CRAWLERS_EMPTY_BODY,
        }}
        skeleton={<OverviewCrawlersSkeleton title={TAB_CRAWLERS} />}
        isEmpty={(report) => crawlerKindItemsOf(report.rows).length === 0}
      >
        {(report) => (
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {overviewCrawlersTotalOf(cellOf(crawlerBotTotalOf(report.rows)))}
            </p>
            <RatioBars
              items={crawlerKindItemsOf(report.rows)}
              limit={OVERVIEW_CRAWLER_KINDS_LIMIT}
              emptyText={OVERVIEW_CRAWLERS_EMPTY}
            />
          </div>
        )}
      </CardBody>
    </OverviewCard>
  );
}

function CountriesCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  return (
    <OverviewCard
      title={TAB_COUNTRIES}
      description={OVERVIEW_COUNTRIES_DESCRIPTION}
      icon={Globe}
      to="/admin/analytics/countries"
      days={days}
    >
      <CardBody
        query={query}
        icon={Globe}
        emptyCopy={(report) =>
          hasKnownCountryOf(countryRowsOf(report.rows)) || countryRowsOf(report.rows).length === 0
            ? { title: OVERVIEW_COUNTRIES_EMPTY_TITLE, description: OVERVIEW_COUNTRIES_EMPTY_BODY }
            : {
                title: OVERVIEW_COUNTRIES_NO_GEO_TITLE,
                description: OVERVIEW_COUNTRIES_NO_GEO_BODY,
              }
        }
        skeleton={<OverviewCountriesSkeleton title={TAB_COUNTRIES} />}
        isEmpty={(report) => topCountryLinesOf(report.rows).length === 0}
      >
        {(report) => (
          <ol aria-label={OVERVIEW_COUNTRIES_LIST_LABEL} className="space-y-1 text-sm">
            {topCountryLinesOf(report.rows).map((line) => (
              <li key={line.code} className="flex justify-between gap-3">
                <span className="truncate">{line.label}</span>
                <span className="font-mono tabular-nums">{line.text}</span>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </OverviewCard>
  );
}

function TopProgress({ rows }: { rows: Parameters<typeof rankingProgressOf>[0] }) {
  const progress = rankingProgressOf(rows);
  const text = progressTextOf(progress);
  return (
    <div className="w-full max-w-xs">
      <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{OVERVIEW_ITEMS_TOP_LABEL}</span>
        <span className="font-semibold text-foreground">{text}</span>
      </div>
      {progress.masked ? null : (
        <div
          role="progressbar"
          aria-label={OVERVIEW_ITEMS_TOP_LABEL}
          aria-valuemin={0}
          aria-valuemax={progress.max}
          aria-valuenow={progress.value}
          aria-valuetext={text}
          className="h-2 overflow-hidden rounded bg-areia-escura/60"
        >
          <div
            className="h-full rounded border"
            style={{
              ...patternCssOf(seriesStyleOf(0)),
              borderColor: CHART_OUTLINE,
              width: `${(progress.value / progress.max) * 100}%`,
              borderWidth: progress.value === 0 ? 0 : undefined,
            }}
          />
        </div>
      )}
    </div>
  );
}

function ItemsCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useItems(days);
  return (
    <OverviewCard
      title={TAB_ITEMS}
      description={OVERVIEW_ITEMS_DESCRIPTION}
      icon={Package}
      to="/admin/analytics/items"
      days={days}
    >
      <CardBody
        query={query}
        icon={Package}
        emptyCopy={{ title: OVERVIEW_ITEMS_EMPTY, description: OVERVIEW_ITEMS_EMPTY_BODY }}
        skeleton={<OverviewItemsSkeleton title={TAB_ITEMS} />}
        isEmpty={() => false}
      >
        {(report) => {
          const products = itemsViewOf(report, REMOVED_ITEM).products;
          const top = rankingsOf(products).works[0];
          if (top) {
            return (
              <div className="space-y-1">
                <p className="font-medium">{top.name}</p>
                <p className="text-sm text-muted-foreground">
                  {overviewItemHintOf(cellOf(top.paid), cellOf(top.addToBag))}
                </p>
              </div>
            );
          }
          return (
            <ReportEmpty
              variant="compact"
              icon={Package}
              title={OVERVIEW_ITEMS_EMPTY}
              description={OVERVIEW_ITEMS_EMPTY_BODY}
              action={<TopProgress rows={products} />}
            />
          );
        }}
      </CardBody>
    </OverviewCard>
  );
}

function ConsentCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopClientEvents, days],
    queryFn: () => getClientEventsReport({ data: { days } }),
  });
  return (
    <OverviewCard
      title={TAB_CLIENT}
      description={OVERVIEW_CONSENT_DESCRIPTION}
      icon={ShieldCheck}
      to="/admin/analytics/consent"
      days={days}
    >
      <CardBody
        query={query}
        icon={ShieldCheck}
        offAware={false}
        emptyCopy={(report) =>
          report.enabled
            ? EMPTY_COPY[ReportEmptyCause.NoConsent]
            : { title: OVERVIEW_CONSENT_OFF_TITLE, description: OVERVIEW_CONSENT_OFF_BODY }
        }
        skeleton={<OverviewConsentSkeleton title={TAB_CLIENT} />}
        isEmpty={(report) => !report.enabled || eventsTotalOf(report.rows) === 0}
      >
        {(report) => (
          <p className="text-sm">{overviewConsentLineOf(eventsTotalTextOf(report.rows))}</p>
        )}
      </CardBody>
    </OverviewCard>
  );
}

export function OverviewPage({ days }: { days: AnalyticsPeriodDays }) {
  return (
    <div className="space-y-6">
      <AlertsSection days={days} />
      <KpiRow>
        <TrafficKpis days={days} />
        <FunnelKpis />
      </KpiRow>
      <div aria-label={OVERVIEW_SECTIONS_LABEL} className="grid gap-4 lg:grid-cols-2">
        <TrafficCard days={days} />
        <FunnelCard days={days} />
        <SourcesCard days={days} />
        <CrawlersCard days={days} />
        <CountriesCard days={days} />
        <ItemsCard days={days} />
        <ConsentCard days={days} />
      </div>
    </div>
  );
}
