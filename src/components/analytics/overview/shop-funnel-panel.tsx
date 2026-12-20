import { useQuery } from "@tanstack/react-query";
import { CountryFlag } from "@/components/analytics/overview/country-flag";
import { cellOf, ptDecimalOf } from "@/components/analytics/overview/format";
import { ReportTable, type ReportColumn } from "@/components/analytics/overview/report-table";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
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
import { countryLabelOf, countryNameOf } from "@/lib/analytics/overview/country-derive";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { getRenderStatus } from "@/lib/analytics/overview/traffic.functions";
import {
  FUNNEL_CHART_ALL_MARKETS,
  FUNNEL_CHART_NOTE,
  FUNNEL_CHART_TITLE_PREFIX,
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
  FUNNEL_STEP_ABANDONED_NOTE,
  FUNNEL_STEP_VIEWS,
  FUNNEL_STEP_VIEWS_NOTE,
  funnelChartSummaryOf,
  funnelSinceNoteOf,
} from "@/lib/analytics/overview/funnel-texts";
import {
  funnelRowsOf,
  funnelTotalOf,
  paidExceedsStartedOf,
  type FunnelReport,
  type FunnelRow,
} from "@/lib/analytics/overview/funnel-types";
import { Lock, ShoppingCart, Funnel as FunnelIcon } from "lucide-react";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import { FUNNEL_COLOR } from "./overview-colors";
import { CardHeading, KpiCard, KpiGrid } from "./overview-parts";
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

const BAR_MIN_WIDTH = 64;

function StepBar({ step }: { step: ReturnType<typeof funnelStepsOf>[number] }) {
  if (step.masked) {
    return (
      <div className="flex h-14 w-full items-center rounded-xl bg-areia-escura px-4 text-xl font-semibold text-muted-foreground">
        {step.text}
      </div>
    );
  }
  return (
    <div
      className="flex h-14 items-center rounded-xl px-4 text-xl font-semibold text-card"
      style={{
        width: `${step.widthPercent}%`,
        minWidth: BAR_MIN_WIDTH,
        backgroundColor: FUNNEL_COLOR[step.key] ?? FUNNEL_COLOR["bag"],
      }}
    >
      {step.text}
    </div>
  );
}

function FunnelBars({ row }: { row: FunnelRow }) {
  const steps = funnelStepsOf(row);
  return (
    <ol aria-label={funnelChartSummaryOf(funnelStepsLabelOf(steps))} className="mt-6 space-y-1">
      <li className="flex flex-wrap items-center gap-4">
        <span className="shrink-0 basis-[150px] text-sm font-medium">{FUNNEL_STEP_VIEWS}</span>
        <div className="flex h-14 min-w-40 flex-[1_1_300px] items-center rounded-xl border-2 border-dashed border-tinta-suave/70 px-4 text-xl font-semibold text-muted-foreground">
          {FUNNEL_STEP_VIEWS_NOTE}
        </div>
      </li>
      {steps.map((step, index) => (
        <li key={step.key} className={index === 0 ? "pt-3" : undefined}>
          <div className="flex flex-wrap items-center gap-4">
            <span className="shrink-0 basis-[150px] text-sm font-medium" title={step.label}>
              {step.label}
            </span>
            <div className="min-w-0 flex-[1_1_300px]">
              <StepBar step={step} />
            </div>
          </div>
          {step.dropText ? (
            <p className="my-1.5 text-[13px] text-terracota-escura sm:ml-[166px]">
              {ptDecimalOf(step.dropText)}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function AbandonedCard({ row }: { row: FunnelRow }) {
  return (
    <SectionCard padding="lg">
      <CardHeading icon={ShoppingCart} title={FUNNEL_COL_ABANDONED} />
      <p className="mt-2 font-display text-[48px] leading-[1.1] font-medium text-foreground">
        {maskedAbandonedText(row)}
      </p>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
        {FUNNEL_STEP_ABANDONED_NOTE}
      </p>
    </SectionCard>
  );
}

function GateStat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="font-display text-[32px] leading-tight text-foreground">{value}</p>
      <p className="text-[13px] text-muted-foreground">{label}</p>
    </div>
  );
}

function GateCard({ rows }: { rows: FunnelRow[] }) {
  const gated = rows.filter((row) => row.accountGateSeen > 0 || row.accountGateDone > 0);
  if (gated.length === 0) return null;
  const total = funnelTotalOf(gated);
  const lines = linesOf(gated);
  return (
    <SectionCard padding="lg">
      <CardHeading icon={Lock} title={FUNNEL_GATE_TITLE} description={FUNNEL_GATE_HEADLINE} />
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
        <GateStat value={cellOf(total.accountGateSeen)} label={FUNNEL_GATE_SEEN_SUFFIX} />
        <GateStat value={cellOf(total.accountGateDone)} label={FUNNEL_GATE_DONE_SUFFIX} />
        {isGateVisible(total) ? (
          <>
            <GateStat value={maskedGateDropText(total)} label={FUNNEL_GATE_DROP} />
            <GateStat
              value={ptDecimalOf(maskedGateRateText(total))}
              label={FUNNEL_GATE_DROP_RATE}
            />
          </>
        ) : null}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{FUNNEL_GATE_FOOTNOTE}</p>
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
  const singleCode = rows.length === 1 ? (rows[0]?.countryCode ?? "") : null;
  const singleMarket = singleCode ? countryNameOf(singleCode) : null;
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
          <KpiGrid>
            {rateKpisOf(totals).map((kpi) => (
              <KpiCard
                key={kpi.key}
                label={kpi.label}
                value={ptDecimalOf(kpi.value)}
                hint={kpi.hint}
              />
            ))}
          </KpiGrid>
          {rows.some(paidExceedsStartedOf) ? (
            <AlertBanner variant="error">{FUNNEL_QUALITY_FLAG}</AlertBanner>
          ) : null}
          <div className="flex flex-wrap items-start gap-4">
            <SectionCard padding="lg" className="min-w-0 flex-[2_1_560px]">
              <CardHeading
                icon={FunnelIcon}
                title={
                  <>
                    {FUNNEL_CHART_TITLE_PREFIX}
                    {singleCode ? (
                      <span className="inline-flex items-center gap-2">
                        <CountryFlag code={singleCode} />
                        <span>{singleMarket}</span>
                      </span>
                    ) : (
                      FUNNEL_CHART_ALL_MARKETS
                    )}
                  </>
                }
                description={FUNNEL_CHART_NOTE}
              />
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
            <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
              <AbandonedCard row={totals} />
              <GateCard rows={rows} />
            </div>
          </div>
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
