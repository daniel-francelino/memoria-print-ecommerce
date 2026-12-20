import { useQuery } from "@tanstack/react-query";
import { cellOf } from "@/components/analytics/overview/format";
import { ReportTable, type ReportColumn } from "@/components/analytics/overview/report-table";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  COL_BAG,
  COL_COUNTRY,
  COL_PAID,
  COL_STARTED,
  FUNNEL_COL_ABANDONED,
  FUNNEL_COL_BAG_TO_CHECKOUT,
  FUNNEL_COL_CHECKOUT_TO_PAID,
  FUNNEL_GATE_DONE,
  FUNNEL_GATE_DROP,
  FUNNEL_GATE_DROP_RATE,
  FUNNEL_GATE_SEEN,
  FUNNEL_GATE_TITLE,
  FUNNEL_QUALITY_FLAG,
  FUNNEL_QUALITY_MARK,
  FUNNEL_QUALITY_MARK_TEXT,
  FUNNEL_TITLE,
  TOTAL_LABEL,
  funnelCountersSinceOf,
} from "@/lib/analytics/overview/analytics-texts";
import { countryLabelOf } from "@/lib/analytics/overview/country-derive";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { getRenderStatus } from "@/lib/analytics/overview/traffic.functions";
import {
  FUNNEL_CHART_ALL_MARKETS,
  FUNNEL_CHART_NOTE,
  FUNNEL_COUNTRY_TABLE_TITLE,
  FUNNEL_EMPTY_DESCRIPTION,
  FUNNEL_EMPTY_TITLE,
  FUNNEL_OFF_DESCRIPTION,
  FUNNEL_OFF_TITLE,
  FUNNEL_GATE_DONE_SUFFIX,
  FUNNEL_GATE_FOOTNOTE,
  FUNNEL_GATE_HEADLINE,
  FUNNEL_GATE_SEEN_SUFFIX,
  FUNNEL_GATE_TABLE_TITLE,
  FUNNEL_RATES_LABEL,
  FUNNEL_STEP_ABANDONED_NOTE,
  FUNNEL_STEP_VIEWS,
  FUNNEL_STEP_VIEWS_NOTE,
  funnelChartSummaryOf,
  funnelChartTitleOf,
  funnelSinceNoteOf,
} from "@/lib/analytics/overview/funnel-texts";
import {
  funnelRowsOf,
  funnelTotalOf,
  paidExceedsStartedOf,
  type FunnelReport,
  type FunnelRow,
} from "@/lib/analytics/overview/funnel-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";
import { CollapsibleData } from "./collapsible-data";
import { FunnelBodySkeleton } from "./funnel-skeleton";
import {
  funnelStepsLabelOf,
  funnelStepsOf,
  isGateVisible,
  maskedAbandonedText,
  maskedGateDropText,
  maskedGateRateText,
  maskedRatioText,
  rateKpisOf,
} from "./funnel-view";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";

type Line = { key: string; label: string; row: FunnelRow };

const linesOf = (rows: FunnelRow[]): Line[] => [
  ...rows.map((row) => ({ key: row.countryCode, label: countryLabelOf(row.countryCode), row })),
  ...(rows.length > 1 ? [{ key: TOTAL_LABEL, label: TOTAL_LABEL, row: funnelTotalOf(rows) }] : []),
];

const FUNNEL_COLUMNS: readonly ReportColumn<Line>[] = [
  {
    header: COL_COUNTRY,
    cell: ({ label, row }) => (
      <>
        {label}
        {paidExceedsStartedOf(row) ? (
          <>
            {" "}
            <span aria-hidden>{FUNNEL_QUALITY_MARK}</span>
            <span className="text-destructive"> {FUNNEL_QUALITY_MARK_TEXT}</span>
          </>
        ) : null}
      </>
    ),
  },
  { header: COL_BAG, end: true, cell: ({ row }) => cellOf(row.addToBag) },
  { header: COL_STARTED, end: true, cell: ({ row }) => cellOf(row.checkoutBegin) },
  { header: COL_PAID, end: true, cell: ({ row }) => cellOf(row.paid) },
  { header: FUNNEL_COL_ABANDONED, end: true, cell: ({ row }) => maskedAbandonedText(row) },
  {
    header: FUNNEL_COL_BAG_TO_CHECKOUT,
    end: true,
    cell: ({ row }) => maskedRatioText(row.checkoutBegin, row.addToBag),
  },
  {
    header: FUNNEL_COL_CHECKOUT_TO_PAID,
    end: true,
    cell: ({ row }) => maskedRatioText(row.paid, row.checkoutBegin),
  },
];

const GATE_COLUMNS: readonly ReportColumn<Line>[] = [
  { header: COL_COUNTRY, cell: ({ label }) => label },
  { header: FUNNEL_GATE_SEEN, end: true, cell: ({ row }) => cellOf(row.accountGateSeen) },
  { header: FUNNEL_GATE_DONE, end: true, cell: ({ row }) => cellOf(row.accountGateDone) },
  { header: FUNNEL_GATE_DROP, end: true, cell: ({ row }) => maskedGateDropText(row) },
  { header: FUNNEL_GATE_DROP_RATE, end: true, cell: ({ row }) => maskedGateRateText(row) },
];

function FunnelBars({ row }: { row: FunnelRow }) {
  const steps = funnelStepsOf(row);
  return (
    <ol aria-label={funnelChartSummaryOf(funnelStepsLabelOf(steps))} className="space-y-1">
      <li className="grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 py-1 text-sm text-muted-foreground">
        <span>{FUNNEL_STEP_VIEWS}</span>
        <span>{FUNNEL_STEP_VIEWS_NOTE}</span>
      </li>
      {steps.map((step, index) => (
        <li key={step.key} className="py-1 text-sm">
          <div className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3">
            <span className="truncate" title={step.label}>
              {step.label}
            </span>
            <span aria-hidden="true" className="h-3 rounded-sm bg-areia-escura/60">
              <span
                className="block h-full rounded-sm border"
                style={{
                  ...patternCssOf(seriesStyleOf(index)),
                  borderColor: CHART_OUTLINE,
                  width: `${step.widthPercent}%`,
                  borderWidth: step.widthPercent === 0 ? 0 : undefined,
                }}
              />
            </span>
            <span className="font-mono tabular-nums">{step.text}</span>
          </div>
          {step.dropText ? (
            <p className="mt-1 pl-0 text-xs text-terracota-escura sm:pl-[10.75rem]">
              {step.dropText}
            </p>
          ) : null}
        </li>
      ))}
      <li className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 border-t border-border py-2 text-sm">
        <span>{FUNNEL_COL_ABANDONED}</span>
        <span className="text-xs text-muted-foreground">{FUNNEL_STEP_ABANDONED_NOTE}</span>
        <span className="font-mono tabular-nums">{maskedAbandonedText(row)}</span>
      </li>
    </ol>
  );
}

function GateCard({ rows }: { rows: FunnelRow[] }) {
  const gated = rows.filter((row) => row.accountGateSeen > 0 || row.accountGateDone > 0);
  if (gated.length === 0) return null;
  const total = funnelTotalOf(gated);
  const lines = linesOf(gated);
  return (
    <SectionCard title={FUNNEL_GATE_TITLE}>
      <p className="text-sm text-muted-foreground">{FUNNEL_GATE_HEADLINE}</p>
      <KpiRow>
        <KpiItem label={FUNNEL_GATE_SEEN_SUFFIX} value={cellOf(total.accountGateSeen)} />
        <KpiItem label={FUNNEL_GATE_DONE_SUFFIX} value={cellOf(total.accountGateDone)} />
        {isGateVisible(total) ? (
          <>
            <KpiItem label={FUNNEL_GATE_DROP} value={maskedGateDropText(total)} />
            <KpiItem label={FUNNEL_GATE_DROP_RATE} value={maskedGateRateText(total)} />
          </>
        ) : null}
      </KpiRow>
      <p className="text-xs text-muted-foreground">{FUNNEL_GATE_FOOTNOTE}</p>
      <CollapsibleData
        title={FUNNEL_GATE_TABLE_TITLE}
        rows={lines.length}
        defaultOpen={gated.length > 1}
      >
        <ReportTable
          caption={FUNNEL_GATE_TITLE}
          columns={GATE_COLUMNS}
          rows={lines}
          rowKey={(line) => line.key}
        />
      </CollapsibleData>
    </SectionCard>
  );
}

function FunnelContent({ report, trackingOff }: { report: FunnelReport; trackingOff: boolean }) {
  const rows = funnelRowsOf(report.rows);
  const totals = funnelTotalOf(rows);
  const singleMarket = rows.length === 1 ? countryLabelOf(rows[0]?.countryCode ?? "") : null;
  const lines = linesOf(rows);
  return (
    <div className="space-y-4">
      {rows.length === 0 ? (
        <SectionCard title={FUNNEL_TITLE}>
          {trackingOff ? (
            <ReportEmpty
              variant="compact"
              cause={ReportEmptyCause.TrackingOff}
              title={FUNNEL_OFF_TITLE}
              description={FUNNEL_OFF_DESCRIPTION}
            />
          ) : (
            <ReportEmpty
              variant="compact"
              title={FUNNEL_EMPTY_TITLE}
              description={FUNNEL_EMPTY_DESCRIPTION}
            />
          )}
        </SectionCard>
      ) : (
        <>
          <SectionCard title={FUNNEL_RATES_LABEL}>
            <KpiRow>
              {rateKpisOf(totals).map((kpi) => (
                <KpiItem
                  key={kpi.key}
                  label={kpi.label}
                  value={kpi.value}
                  {...(kpi.hint ? { hint: kpi.hint } : {})}
                />
              ))}
            </KpiRow>
          </SectionCard>
          {rows.some(paidExceedsStartedOf) ? (
            <AlertBanner variant="error">{FUNNEL_QUALITY_FLAG}</AlertBanner>
          ) : null}
          <SectionCard title={funnelChartTitleOf(singleMarket ?? FUNNEL_CHART_ALL_MARKETS)}>
            <p className="text-xs text-muted-foreground">{FUNNEL_CHART_NOTE}</p>
            <FunnelBars row={totals} />
            <CollapsibleData
              title={FUNNEL_COUNTRY_TABLE_TITLE}
              rows={lines.length}
              defaultOpen={rows.length > 1}
            >
              <ReportTable
                caption={FUNNEL_TITLE}
                columns={FUNNEL_COLUMNS}
                rows={lines}
                rowKey={(line) => line.key}
              />
            </CollapsibleData>
          </SectionCard>
          <GateCard rows={rows} />
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {funnelSinceNoteOf(funnelCountersSinceOf(report.counters_since), singleMarket)}
      </p>
    </div>
  );
}

export function ShopFunnelPanel() {
  const auth = useAuth();
  const enabled = can(auth, Action.Shop.View);
  const query = useQuery({
    queryKey: [QueryKey.ShopFunnel],
    queryFn: () => getShopFunnel(),
    enabled,
  });
  const status = useQuery({
    queryKey: [QueryKey.ShopRenderStatus],
    queryFn: () => getRenderStatus(),
    enabled,
  });
  const trackingOff = status.data?.ok === true && !status.data.status.enabled;
  if (!enabled) return null;
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      fetching={query.isFetching}
      onRetry={() => void query.refetch()}
      skeleton={<FunnelBodySkeleton />}
    >
      {(report) => <FunnelContent report={report} trackingOff={trackingOff} />}
    </ReportBody>
  );
}
