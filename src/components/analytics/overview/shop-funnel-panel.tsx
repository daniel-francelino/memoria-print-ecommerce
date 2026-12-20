import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleOff, CreditCard, Funnel, ShoppingBag } from "lucide-react";
import { cellOf, percentOfBps } from "@/components/analytics/overview/format";
import { ReportTable, type ReportColumn } from "@/components/analytics/overview/report-table";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  COL_BAG,
  COL_COUNTRY,
  COL_PAID,
  COL_STARTED,
  EMPTY,
  FUNNEL_BODY_NOTE,
  FUNNEL_COL_ABANDONED,
  FUNNEL_COL_BAG_TO_CHECKOUT,
  FUNNEL_COL_CHECKOUT_TO_PAID,
  FUNNEL_DESCRIPTION,
  FUNNEL_GATE_DONE,
  FUNNEL_GATE_DROP,
  FUNNEL_GATE_DROP_RATE,
  FUNNEL_GATE_NOTE,
  FUNNEL_GATE_SEEN,
  FUNNEL_GATE_TITLE,
  FUNNEL_QUALITY_FLAG,
  FUNNEL_QUALITY_MARK,
  FUNNEL_QUALITY_MARK_TEXT,
  FUNNEL_TITLE,
  TOTAL_LABEL,
  funnelCountersSinceOf,
} from "@/lib/analytics/overview/analytics-texts";
import { NO_VALUE, isSmallCell } from "@/lib/analytics/overview/cells";
import { countryLabelOf } from "@/lib/analytics/overview/country-derive";
import { getShopFunnel } from "@/lib/analytics/overview/funnel.functions";
import {
  abandonedOf,
  funnelRowsOf,
  funnelTotalOf,
  gateDropOf,
  paidExceedsStartedOf,
  ratioBps,
  type FunnelReport,
  type FunnelRow,
} from "@/lib/analytics/overview/funnel-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";
import { InlineEmpty } from "./inline-empty";
import { ReportBody } from "./report-body";
import { FunnelSkeleton } from "./report-skeletons";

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
  { header: COL_BAG, end: true, cell: ({ row }) => row.addToBag },
  { header: COL_STARTED, end: true, cell: ({ row }) => row.checkoutBegin },
  { header: COL_PAID, end: true, cell: ({ row }) => row.paid },
  { header: FUNNEL_COL_ABANDONED, end: true, cell: ({ row }) => abandonedOf(row) },
  {
    header: FUNNEL_COL_BAG_TO_CHECKOUT,
    end: true,
    cell: ({ row }) => percentOfBps(ratioBps(row.checkoutBegin, row.addToBag)),
  },
  {
    header: FUNNEL_COL_CHECKOUT_TO_PAID,
    end: true,
    cell: ({ row }) => percentOfBps(ratioBps(row.paid, row.checkoutBegin)),
  },
];

const isGateVisible = (row: FunnelRow) =>
  !isSmallCell(row.accountGateSeen) && !isSmallCell(row.accountGateDone);

const GATE_COLUMNS: readonly ReportColumn<Line>[] = [
  { header: COL_COUNTRY, cell: ({ label }) => label },
  { header: FUNNEL_GATE_SEEN, end: true, cell: ({ row }) => cellOf(row.accountGateSeen) },
  { header: FUNNEL_GATE_DONE, end: true, cell: ({ row }) => cellOf(row.accountGateDone) },
  {
    header: FUNNEL_GATE_DROP,
    end: true,
    cell: ({ row }) => (isGateVisible(row) ? gateDropOf(row) : NO_VALUE),
  },
  {
    header: FUNNEL_GATE_DROP_RATE,
    end: true,
    cell: ({ row }) =>
      isGateVisible(row) ? percentOfBps(ratioBps(gateDropOf(row), row.accountGateSeen)) : NO_VALUE,
  },
];

function GateCard({ rows }: { rows: FunnelRow[] }) {
  const gated = rows.filter((row) => row.accountGateSeen > 0 || row.accountGateDone > 0);
  if (gated.length === 0) return null;
  return (
    <SectionCard title={FUNNEL_GATE_TITLE}>
      <p className="text-xs text-muted-foreground">{FUNNEL_GATE_NOTE}</p>
      <ReportTable
        caption={FUNNEL_GATE_TITLE}
        columns={GATE_COLUMNS}
        rows={linesOf(gated)}
        rowKey={(line) => line.key}
      />
    </SectionCard>
  );
}

function FunnelContent({ report }: { report: FunnelReport }) {
  const rows = funnelRowsOf(report.rows);
  const totals = funnelTotalOf(rows);
  return (
    <div className="space-y-4">
      <SectionCard title={FUNNEL_TITLE} icon={Funnel}>
        <p className="text-sm text-muted-foreground">{FUNNEL_DESCRIPTION}</p>
        <p className="text-xs text-muted-foreground">
          {funnelCountersSinceOf(report.counters_since)}
        </p>
        {rows.length === 0 ? (
          <InlineEmpty text={EMPTY} />
        ) : (
          <>
            <KpiRow>
              <KpiItem icon={ShoppingBag} label={COL_BAG} value={String(totals.addToBag)} />
              <KpiItem icon={CreditCard} label={COL_STARTED} value={String(totals.checkoutBegin)} />
              <KpiItem icon={CircleCheck} label={COL_PAID} value={String(totals.paid)} />
              <KpiItem
                icon={CircleOff}
                label={FUNNEL_COL_ABANDONED}
                value={String(abandonedOf(totals))}
              />
            </KpiRow>
            {rows.some(paidExceedsStartedOf) ? (
              <AlertBanner variant="error">{FUNNEL_QUALITY_FLAG}</AlertBanner>
            ) : null}
            <ReportTable
              caption={FUNNEL_TITLE}
              columns={FUNNEL_COLUMNS}
              rows={linesOf(rows)}
              rowKey={(line) => line.key}
            />
          </>
        )}
        <p className="text-xs text-muted-foreground">{FUNNEL_BODY_NOTE}</p>
      </SectionCard>
      <GateCard rows={rows} />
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
  if (!enabled) return null;
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      skeleton={<FunnelSkeleton />}
    >
      {(report) => <FunnelContent report={report} />}
    </ReportBody>
  );
}
