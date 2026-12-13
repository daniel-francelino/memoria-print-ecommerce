import { useReportMoney } from "./report-currency";

export const PAGE_SIZE = 10;

export const RIGHT = "text-right tabular-nums";

export function Margin({
  netCents,
  costCents,
  missing,
}: {
  netCents: number;
  costCents: number | null;
  missing: boolean | null;
}) {
  const formatMoney = useReportMoney();
  if (costCents === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span>
      {formatMoney(netCents - costCents)}
      {missing ? <span className="ml-1 text-xs text-muted-foreground">provisória</span> : null}
    </span>
  );
}
