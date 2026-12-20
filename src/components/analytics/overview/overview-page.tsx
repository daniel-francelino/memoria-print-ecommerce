import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Activity, Bot, Funnel, Globe, Link2, Package, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { cellOf, percentOfBps } from "@/components/analytics/overview/format";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import {
  BOT_SHARE_LABEL,
  COL_BAG,
  COL_BOTS,
  COL_HUMAN,
  COL_PAID,
  COL_STARTED,
  CRAWLERS_DESCRIPTION,
  EMPTY,
  KIND_LABEL,
  LOAD_ERROR_FALLBACK,
  OVERVIEW_CLIENT_EVENTS,
  OVERVIEW_LOADING,
  OVERVIEW_TOP_COUNTRY,
  OVERVIEW_TOP_CRAWLED,
  OVERVIEW_TOP_ITEM,
  OVERVIEW_TOP_SOURCE,
  CLIENT_DESCRIPTION,
  CLIENT_OFF_TITLE,
  CLIENT_SAMPLE_LABEL,
  COUNTRIES_DESCRIPTION,
  FUNNEL_FIXED_CHIP,
  FUNNEL_PAGE_DESCRIPTION,
  ITEMS_DESCRIPTION,
  REMOVED_ITEM,
  SOURCES_DESCRIPTION,
  SOURCE_LABEL,
  TAB_CLIENT,
  TAB_COUNTRIES,
  TAB_CRAWLERS,
  TAB_FUNNEL,
  TAB_ITEMS,
  TAB_SOURCES,
  TAB_TRAFFIC,
  TRAFFIC_DESCRIPTION,
  overviewItemHintOf,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { NO_VALUE } from "@/lib/analytics/overview/cells";
import { getClientEventsReport } from "@/lib/analytics/overview/client-events.functions";
import { countryLabelOf, topPeopleCountriesOf } from "@/lib/analytics/overview/country-derive";
import {
  crawlerRowsOf,
  itemsViewOf,
  rankingsOf,
  sourceClassRowsOf,
  sumOf,
  trafficSummaryOf,
} from "@/lib/analytics/overview/derive";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { funnelRowsOf, funnelTotalOf } from "@/lib/analytics/overview/funnel-types";
import {
  getItemsReport,
  getSourcesReport,
  getTrafficReport,
} from "@/lib/analytics/overview/traffic.functions";
import type { AnalyticsPeriodDays } from "@/lib/analytics/overview/traffic-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import type { Failure } from "@/lib/shared/server-utils";
import { OverviewCard } from "./overview-cards";
import { ReportBody } from "./report-body";

const CARD_SKELETON = <ListSkeleton rows={1} height="h-16" />;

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

const useFunnel = (enabled: boolean) =>
  useQuery({
    queryKey: [QueryKey.ShopFunnel],
    queryFn: () => getShopFunnel(),
    enabled,
  });

function CardBody<T>({
  query,
  isEmpty,
  icon,
  children,
}: {
  query: UseQueryResult<Loaded<T> | Failure>;
  isEmpty: (report: T) => boolean;
  icon: typeof Activity;
  children: (report: T) => ReactNode;
}) {
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      skeleton={CARD_SKELETON}
    >
      {(report) => (isEmpty(report) ? <EmptyState icon={icon} title={EMPTY} /> : children(report))}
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
  const hint = state.report ? rulesLabelOf(state.report.rule_versions) : state.hint;
  return (
    <>
      <KpiItem label={COL_HUMAN} value={summary ? cellOf(summary.human) : NO_VALUE} hint={hint} />
      <KpiItem
        label={BOT_SHARE_LABEL}
        value={summary ? percentOfBps(summary.botShareBps) : NO_VALUE}
        hint={hint}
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
  const hint = state.report ? FUNNEL_FIXED_CHIP : state.hint;
  return (
    <>
      <KpiItem label={COL_BAG} value={totals ? String(totals.addToBag) : NO_VALUE} hint={hint} />
      <KpiItem label={COL_PAID} value={totals ? String(totals.paid) : NO_VALUE} hint={hint} />
    </>
  );
}

function TrafficCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  return (
    <OverviewCard
      title={TAB_TRAFFIC}
      description={TRAFFIC_DESCRIPTION}
      icon={Activity}
      to="/admin/analytics/traffic"
      days={days}
    >
      <CardBody
        query={query}
        icon={Activity}
        isEmpty={(report) => trafficSummaryOf(report.rows).total === 0}
      >
        {(report) => {
          const summary = trafficSummaryOf(report.rows);
          const hint = rulesLabelOf(report.rule_versions);
          return (
            <KpiRow>
              <KpiItem label={COL_HUMAN} value={cellOf(summary.human)} hint={hint} />
              <KpiItem label={COL_BOTS} value={cellOf(summary.bots)} hint={hint} />
            </KpiRow>
          );
        }}
      </CardBody>
    </OverviewCard>
  );
}

function CountriesCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useTraffic(days);
  return (
    <OverviewCard
      title={TAB_COUNTRIES}
      description={COUNTRIES_DESCRIPTION}
      icon={Globe}
      to="/admin/analytics/countries"
      days={days}
    >
      <CardBody
        query={query}
        icon={Globe}
        isEmpty={(report) => topPeopleCountriesOf(report.rows).length === 0}
      >
        {(report) => {
          const top = topPeopleCountriesOf(report.rows)[0];
          return top ? (
            <KpiRow>
              <KpiItem
                label={OVERVIEW_TOP_COUNTRY}
                value={countryLabelOf(top.code)}
                hint={rulesLabelOf(report.rule_versions)}
              />
              <KpiItem label={COL_HUMAN} value={cellOf(top.renders)} />
            </KpiRow>
          ) : null;
        }}
      </CardBody>
    </OverviewCard>
  );
}

function SourcesCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopSources, days],
    queryFn: () => getSourcesReport({ data: { days } }),
  });
  return (
    <OverviewCard
      title={TAB_SOURCES}
      description={SOURCES_DESCRIPTION}
      icon={Link2}
      to="/admin/analytics/sources"
      days={days}
    >
      <CardBody
        query={query}
        icon={Link2}
        isEmpty={(report) => sourceClassRowsOf(report.rows).length === 0}
      >
        {(report) => {
          const top = sourceClassRowsOf(report.rows)[0];
          return top ? (
            <KpiRow>
              <KpiItem
                label={OVERVIEW_TOP_SOURCE}
                value={SOURCE_LABEL[top.source]}
                hint={rulesLabelOf(report.rule_versions)}
              />
              <KpiItem label={COL_HUMAN} value={cellOf(top.total)} />
            </KpiRow>
          ) : null;
        }}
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
      description={FUNNEL_PAGE_DESCRIPTION}
      icon={Funnel}
      to="/admin/analytics/funnel"
      days={days}
      fixedPeriod
    >
      <CardBody query={query} icon={Funnel} isEmpty={(report) => report.rows.length === 0}>
        {(report) => {
          const totals = funnelTotalOf(funnelRowsOf(report.rows));
          return (
            <KpiRow>
              <KpiItem label={COL_BAG} value={String(totals.addToBag)} />
              <KpiItem label={COL_STARTED} value={String(totals.checkoutBegin)} />
              <KpiItem label={COL_PAID} value={String(totals.paid)} />
            </KpiRow>
          );
        }}
      </CardBody>
    </OverviewCard>
  );
}

function ItemsCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useItems(days);
  const rankingOf = (report: Parameters<typeof itemsViewOf>[0]) =>
    rankingsOf(itemsViewOf(report, REMOVED_ITEM).products).works[0];
  return (
    <OverviewCard
      title={TAB_ITEMS}
      description={ITEMS_DESCRIPTION}
      icon={Package}
      to="/admin/analytics/items"
      days={days}
    >
      <CardBody query={query} icon={Package} isEmpty={(report) => !rankingOf(report)}>
        {(report) => {
          const top = rankingOf(report);
          return top ? (
            <KpiRow>
              <KpiItem
                label={OVERVIEW_TOP_ITEM}
                value={top.name}
                hint={overviewItemHintOf(cellOf(top.paid), cellOf(top.addToBag))}
              />
            </KpiRow>
          ) : null;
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
      description={CRAWLERS_DESCRIPTION}
      icon={Bot}
      to="/admin/analytics/crawlers"
      days={days}
    >
      <CardBody
        query={query}
        icon={Bot}
        isEmpty={(report) => crawlerRowsOf(report.rows).length === 0}
      >
        {(report) => {
          const rows = crawlerRowsOf(report.rows);
          const top = rows[0];
          return top ? (
            <KpiRow>
              <KpiItem
                label={COL_BOTS}
                value={cellOf(sumOf(rows.map((row) => row.total)))}
                hint={rulesLabelOf(report.rule_versions)}
              />
              <KpiItem label={OVERVIEW_TOP_CRAWLED} value={KIND_LABEL[top.kind]} />
            </KpiRow>
          ) : null;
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
      description={CLIENT_DESCRIPTION}
      icon={ShieldCheck}
      to="/admin/analytics/consent"
      days={days}
    >
      <CardBody query={query} icon={ShieldCheck} isEmpty={(report) => report.rows.length === 0}>
        {(report) => (
          <KpiRow>
            <KpiItem
              label={OVERVIEW_CLIENT_EVENTS}
              value={cellOf(sumOf(report.rows.map((row) => row.total)))}
              hint={report.enabled ? CLIENT_SAMPLE_LABEL : CLIENT_OFF_TITLE}
            />
          </KpiRow>
        )}
      </CardBody>
    </OverviewCard>
  );
}

export function OverviewPage({ days }: { days: AnalyticsPeriodDays }) {
  return (
    <div className="space-y-6">
      <KpiRow>
        <TrafficKpis days={days} />
        <FunnelKpis />
      </KpiRow>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <TrafficCard days={days} />
        <CountriesCard days={days} />
        <SourcesCard days={days} />
        <FunnelCard days={days} />
        <ItemsCard days={days} />
        <CrawlersCard days={days} />
        <ConsentCard days={days} />
      </div>
    </div>
  );
}
