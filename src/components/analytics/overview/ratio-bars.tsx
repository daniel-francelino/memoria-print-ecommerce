import { useMemo } from "react";
import { InlineEmpty } from "./inline-empty";
import { CHART_OUTLINE, seriesStyleOf, patternCssOf } from "./chart-colors";
import { rankedLabelOf, rankedRowsOf } from "./chart-data";
import type { RankedInput } from "./chart-data";

export function RatioBars({
  items,
  limit,
  emptyText,
  className,
}: {
  items: readonly RankedInput[];
  limit?: number;
  emptyText: string;
  className?: string;
}) {
  const rows = useMemo(() => rankedRowsOf(items, limit), [items, limit]);
  if (rows.length === 0) return <InlineEmpty text={emptyText} />;
  return (
    <ol className={className} aria-label={rankedLabelOf(rows)}>
      {rows.map((row) => (
        <li
          key={row.key}
          className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 py-1 text-sm"
        >
          <span className="truncate" title={row.label}>
            {row.label}
          </span>
          <span aria-hidden="true" className="h-3 rounded-sm bg-areia-escura/60">
            <span
              className="block h-full rounded-sm border"
              style={{
                ...patternCssOf(seriesStyleOf(0)),
                borderColor: CHART_OUTLINE,
                width: `${row.widthPercent}%`,
                borderWidth: row.widthPercent === 0 ? 0 : undefined,
              }}
            />
          </span>
          <span className="font-mono tabular-nums">{row.text}</span>
        </li>
      ))}
    </ol>
  );
}
