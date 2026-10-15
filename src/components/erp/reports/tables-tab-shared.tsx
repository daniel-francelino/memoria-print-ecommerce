import { formatMoney } from "@/lib/shared/format";

export const PAGE_SIZE = 10;

export const RIGHT = "text-right tabular-nums";

/** Margin of a row: «—» without a known cost, and a quiet «provisória» while some cost is missing. */
export function Margin({
  netCents,
  costCents,
  missing,
}: {
  netCents: number;
  costCents: number | null;
  missing: boolean | null;
}) {
  if (costCents === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span>
      {formatMoney(netCents - costCents)}
      {missing ? <span className="ml-1 text-xs text-muted-foreground">provisória</span> : null}
    </span>
  );
}
