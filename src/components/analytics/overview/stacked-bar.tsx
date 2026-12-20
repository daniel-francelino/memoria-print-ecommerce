import { useMemo } from "react";
import { InlineEmpty } from "./inline-empty";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";
import { segmentsLabelOf, segmentsOf } from "./chart-data";
import type { SegmentInput } from "./chart-data";

export function StackedBar({
  items,
  emptyText,
  className,
}: {
  items: readonly SegmentInput[];
  emptyText: string;
  className?: string;
}) {
  const rows = useMemo(() => segmentsOf(items), [items]);
  if (rows.length === 0) return <InlineEmpty text={emptyText} />;
  return (
    <div className={className}>
      <div
        role="img"
        aria-label={segmentsLabelOf(rows)}
        className="flex h-4 w-full overflow-hidden rounded-sm border"
        style={{ borderColor: CHART_OUTLINE }}
      >
        {rows.map((row, index) => (
          <span
            key={row.key}
            className="block h-full"
            style={{ ...patternCssOf(seriesStyleOf(index)), width: `${row.widthPercent}%` }}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-3 shrink-0 rounded-[2px] border"
              style={{ ...patternCssOf(seriesStyleOf(index)), borderColor: CHART_OUTLINE }}
            />
            <span>{row.label}</span>
            <span className="font-mono tabular-nums">
              {row.text}
              {row.shareText ? ` · ${row.shareText}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
