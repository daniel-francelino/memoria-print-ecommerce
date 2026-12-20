import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Activity, Bot, Funnel, Globe, Link2, ShieldCheck } from "lucide-react";
import { useMemo } from "react";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  BOT_SHARE_LABEL,
  COL_BAG,
  COL_HUMAN,
  COL_PAID,
  COL_STARTED,
  FUNNEL_FIXED_CHIP,
  LOAD_ERROR_FALLBACK,
  SOURCE_LABEL,
  TAB_COUNTRIES,
  TAB_CRAWLERS,
  TAB_FUNNEL,
  TAB_SOURCES,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { NO_VALUE } from "@/lib/analytics/overview/cells";
import { getClientEventsReport } from "@/lib/analytics/overview/client-events.functions";
import { countryRowsOf, hasKnownCountryOf } from "@/lib/analytics/overview/country-derive";
import { dayRowsOf, sourceClassRowsOf, trafficSummaryOf } from "@/lib/analytics/overview/derive";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { funnelRowsOf, funnelTotalOf } from "@/lib/analytics/overview/funnel-types";
import {
  OVERVIEW_ALERTS_TITLE,
  OVERVIEW_CONSENT_CAPTION,
  OVERVIEW_CONSENT_DESCRIPTION,
  OVERVIEW_CONSENT_OFF_BODY,
  OVERVIEW_CONSENT_OFF_TITLE,
  OVERVIEW_CONSENT_TITLE,
  OVERVIEW_COUNTRIES_DESCRIPTION,
  OVERVIEW_COUNTRIES_EMPTY_BODY,
  OVERVIEW_COUNTRIES_EMPTY_TITLE,
  OVERVIEW_COUNTRIES_LIST_LABEL,
  OVERVIEW_COUNTRIES_NO_GEO_BODY,
  OVERVIEW_COUNTRIES_NO_GEO_TITLE,
  OVERVIEW_CRAWLERS_DESCRIPTION,
  OVERVIEW_CRAWLERS_EMPTY,
  OVERVIEW_CRAWLERS_EMPTY_BODY,
  OVERVIEW_CRAWLERS_EMPTY_TITLE,
  OVERVIEW_DIRECT_NOTE,
  OVERVIEW_FUNNEL_BARS_EMPTY,
  OVERVIEW_FUNNEL_DESCRIPTION,
  OVERVIEW_FUNNEL_EMPTY_BODY,
  OVERVIEW_FUNNEL_EMPTY_TITLE,
  OVERVIEW_LOADING,
  OVERVIEW_SECTIONS_LABEL,
  OVERVIEW_SOURCES_DESCRIPTION,
  OVERVIEW_SOURCES_EMPTY,
  OVERVIEW_SOURCES_EMPTY_BODY,
  OVERVIEW_SOURCES_EMPTY_TITLE,
  OVERVIEW_TRAFFIC_DESCRIPTION,
  OVERVIEW_TRAFFIC_EMPTY_BODY,
  OVERVIEW_TRAFFIC_EMPTY_TITLE,
  OVERVIEW_TRAFFIC_TITLE,
  overviewBagSinceOf,
  overviewBotShareDonutLabelOf,
  overviewCrawlersDescriptionOf,
  overviewHumansSparklineLabelOf,
} from "@/lib/analytics/overview/overview-texts";
import { EMPTY_COPY, ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { getSourcesReport, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import { safeShareBps } from "@/lib/analytics/overview/traffic-rules";
import type { AnalyticsPeriodDays, TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { RenderSource } from "@/lib/shared/analytics/render-constants";
import { Action, can } from "@/lib/shared/auth/actions";
import { QueryKey } from "@/lib/shared/query-keys";
import type { Failure } from "@/lib/shared/server-utils";
import { fillMissingDays } from "./chart-data";
import { eventsTotalOf } from "./consent-logic";
import { rateKpisOf } from "./funnel-view";
import { dayMonthOf, groupedCellOf, ptDecimalOf } from "./format";
import { FUNNEL_COLOR, KIND_COLOR, OverviewColor, SOURCE_COLOR } from "./overview-colors";
import { CardBody, type Loaded } from "./overview-card-body";
import { ItemsCard } from "./overview-items-card";
import {
  botPeakOf,
  botShareKpiOf,
  crawlerBotTotalOf,
  crawlerKindItemsOf,
  funnelBarItemsOf,
  humanSparkOf,
  OVERVIEW_CRAWLER_KINDS_LIMIT,
  overviewAlertsOf,
  paidHintOf,
  topCountryLinesOf,
} from "./overview-logic";
import {
  AttentionCard,
  BotDonut,
  ColorBars,
  KpiCard,
  KpiGrid,
  MapDots,
  OverviewCard,
  SourceBreakdown,
  Sparkline,
} from "./overview-parts";
import {
  OverviewConsentSkeleton,
  OverviewCountriesSkeleton,
  OverviewCrawlersSkeleton,
  OverviewFunnelSkeleton,
  OverviewSourcesSkeleton,
  OverviewTrafficSkeleton,
} from "./overview-skeleton";
import { OverviewTrafficChart } from "./overview-traffic-chart";
import { BOTS_KEY, HUMANS_KEY } from "./overview-traffic-series";
import { classBarItemsOf, directBannerOf } from "./sources-logic";

const NO_HINT = "";

const useTraffic = (days: AnalyticsPeriodDays) =>
  useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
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
  const shareBps = summary ? safeShareBps(summary.bots, summary.total) : null;
  const spark = state.report ? humanSparkOf(state.report.rows) : null;
  return (
    <>
      <KpiCard
        label={COL_HUMAN}
        value={summary ? groupedCellOf(summary.human) : NO_VALUE}
        hint={state.report ? rulesLabelOf(state.report.rule_versions) : state.hint}
        accessory={
          spark ? (
            <Sparkline
              values={spark.values}
              label={overviewHumansSparklineLabelOf(spark.first, spark.last)}
            />
          ) : null
        }
      />
      <KpiCard
        label={BOT_SHARE_LABEL}
        value={share ? share.value : NO_VALUE}
        hint={share ? (share.hint ?? NO_HINT) : state.hint}
        accessory={
          share && shareBps !== null ? (
            <BotDonut shareBps={shareBps} label={overviewBotShareDonutLabelOf(share.value)} />
          ) : null
        }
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
  const since = state.report?.counters_since ?? null;
  return (
    <>
      <KpiCard
        label={COL_BAG}
        value={totals ? groupedCellOf(totals.addToBag) : NO_VALUE}
        hint={
          totals ? (since ? overviewBagSinceOf(dayMonthOf(since)) : FUNNEL_FIXED_CHIP) : state.hint
        }
      />
      <KpiCard
        label={COL_PAID}
        value={totals ? groupedCellOf(totals.paid) : NO_VALUE}
        hint={totals ? (paidHintOf(totals) ?? FUNNEL_FIXED_CHIP) : state.hint}
      />
    </>
  );
}

function Alerts({ report, days }: { report: TrafficReport; days: AnalyticsPeriodDays }) {
  const alerts = useMemo(() => overviewAlertsOf(report.rows), [report.rows]);
  if (alerts.length === 0) return null;
  return (
    <section aria-label={OVERVIEW_ALERTS_TITLE}>
      <h2 className="mb-3 text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">
        {OVERVIEW_ALERTS_TITLE}
      </h2>
      <div className="flex flex-wrap gap-4">
        {alerts.map((alert) => (
          <AttentionCard key={alert.kind} alert={alert} days={days} />
        ))}
      </div>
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
  const peak = useMemo(() => botPeakOf(report.rows), [report.rows]);
  return <OverviewTrafficChart cells={cells} peak={peak} />;
}

function TrafficCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  return (
    <OverviewCard
      title={OVERVIEW_TRAFFIC_TITLE}
      description={OVERVIEW_TRAFFIC_DESCRIPTION}
      icon={Activity}
      to="/admin/analytics/traffic"
      days={days}
      className="min-w-0 flex-[2_1_560px]"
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
      className="min-w-0 flex-[1_1_320px]"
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
          const items = funnelBarItemsOf(total, {
            bag: COL_BAG,
            started: COL_STARTED,
            paid: COL_PAID,
          }).map((item) => ({ ...item, color: FUNNEL_COLOR[item.key] ?? OverviewColor.Human }));
          return (
            <div>
              <ColorBars items={items} emptyText={OVERVIEW_FUNNEL_BARS_EMPTY} />
              <p className="mt-4 space-y-1 text-[13px] leading-relaxed text-muted-foreground">
                {rateKpisOf(total).map((rate) => (
                  <span key={rate.key} className="block">
                    {rate.label}{" "}
                    <strong className="font-semibold text-foreground">
                      {ptDecimalOf(rate.value)}
                    </strong>
                  </span>
                ))}
              </p>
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
      className="min-w-0 flex-[1_1_440px]"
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
          const items = classBarItemsOf(rows, (row) => SOURCE_LABEL[row.source]).map(
            (item, index) => ({
              ...item,
              color: SOURCE_COLOR[rows[index]?.source ?? RenderSource.Direct],
            }),
          );
          return (
            <div className="space-y-2">
              <SourceBreakdown items={items} emptyText={OVERVIEW_SOURCES_EMPTY} />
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
  const description =
    query.data?.ok && crawlerKindItemsOf(query.data.report.rows).length > 0
      ? overviewCrawlersDescriptionOf(groupedCellOf(crawlerBotTotalOf(query.data.report.rows)))
      : OVERVIEW_CRAWLERS_DESCRIPTION;
  return (
    <OverviewCard
      title={TAB_CRAWLERS}
      description={description}
      icon={Bot}
      to="/admin/analytics/crawlers"
      days={days}
      className="min-w-0 flex-[1_1_440px]"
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
          <ColorBars
            items={crawlerKindItemsOf(report.rows).map((item) => ({
              ...item,
              color: KIND_COLOR[item.key],
            }))}
            limit={OVERVIEW_CRAWLER_KINDS_LIMIT}
            emptyText={OVERVIEW_CRAWLERS_EMPTY}
          />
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
      className="min-w-0 flex-[1_1_290px]"
    >
      <CardBody
        query={query}
        icon={Globe}
        emptyArt={<MapDots />}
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

function ConsentCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopClientEvents, days],
    queryFn: () => getClientEventsReport({ data: { days } }),
  });
  return (
    <OverviewCard
      title={OVERVIEW_CONSENT_TITLE}
      description={OVERVIEW_CONSENT_DESCRIPTION}
      icon={ShieldCheck}
      to="/admin/analytics/consent"
      days={days}
      className="min-w-0 flex-[1_1_290px]"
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
        skeleton={<OverviewConsentSkeleton title={OVERVIEW_CONSENT_TITLE} />}
        isEmpty={(report) => !report.enabled || eventsTotalOf(report.rows) === 0}
      >
        {(report) => (
          <div>
            <p className="font-display text-[44px] leading-[1.1] font-medium text-foreground">
              {groupedCellOf(eventsTotalOf(report.rows))}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{OVERVIEW_CONSENT_CAPTION}</p>
          </div>
        )}
      </CardBody>
    </OverviewCard>
  );
}

export function OverviewPage({ days }: { days: AnalyticsPeriodDays }) {
  return (
    <div className="space-y-6">
      <AlertsSection days={days} />
      <KpiGrid>
        <TrafficKpis days={days} />
        <FunnelKpis />
      </KpiGrid>
      <div role="group" aria-label={OVERVIEW_SECTIONS_LABEL} className="space-y-4">
        <div className="flex flex-wrap gap-4">
          <TrafficCard days={days} />
          <FunnelCard days={days} />
        </div>
        <div className="flex flex-wrap gap-4">
          <SourcesCard days={days} />
          <CrawlersCard days={days} />
        </div>
        <div className="flex flex-wrap gap-4">
          <CountriesCard days={days} />
          <ItemsCard days={days} />
          <ConsentCard days={days} />
        </div>
      </div>
    </div>
  );
}
