import { useMemo } from "react";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { ReportEmpty } from "./report-empty";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";
import { geoBarsOf, type GeoBarInput } from "@/lib/analytics/overview/geo-bars-logic";
import type { StateCopy } from "@/lib/analytics/overview/states-texts";

export function GeoBars({
  items,
  label,
  empty,
  reference = null,
  referenceLabel = "",
  color,
  flags = false,
}: {
  items: readonly GeoBarInput[];
  label: string;
  empty: StateCopy;
  reference?: number | null;
  referenceLabel?: string;
  color?: string;
  flags?: boolean;
}) {
  const bars = useMemo(() => geoBarsOf(items, reference), [items, reference]);
  if (bars.rows.length === 0)
    return <ReportEmpty variant="compact" title={empty.title} description={empty.description} />;
  return (
    <ol aria-label={label} className="space-y-0.5">
      {bars.rows.map((row) => (
        <li
          key={row.key}
          className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 py-1 text-sm"
        >
          <span className="flex min-w-0 items-center gap-2" title={row.label}>
            {flags ? <CountryFlag code={row.key} /> : null}
            <span className="truncate">{row.label}</span>
          </span>
          <span
            aria-hidden="true"
            className={
              color
                ? "relative h-3.5 rounded-full bg-areia-escura"
                : "relative h-3 rounded-sm bg-areia-escura/60"
            }
          >
            <span
              className={color ? "block h-full rounded-full" : "block h-full rounded-sm border"}
              style={
                color
                  ? { backgroundColor: color, width: `${row.widthPercent}%` }
                  : {
                      ...patternCssOf(seriesStyleOf(0)),
                      borderColor: CHART_OUTLINE,
                      width: `${row.widthPercent}%`,
                    }
              }
            />
            {bars.referencePercent !== null ? (
              <span
                className="absolute inset-y-[-3px] border-l-2 border-dashed border-tinta"
                style={{ left: `${bars.referencePercent}%` }}
                title={referenceLabel}
              />
            ) : null}
          </span>
          <span className="font-mono tabular-nums">{row.text}</span>
        </li>
      ))}
    </ol>
  );
}
