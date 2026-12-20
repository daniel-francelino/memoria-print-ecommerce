import type { StackSeries } from "./chart-data";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";

export function ChartLegendRow({ series }: { series: readonly StackSeries[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      {series.map((item, index) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block size-3 shrink-0 rounded-[2px] border"
            style={{ ...patternCssOf(seriesStyleOf(index)), borderColor: CHART_OUTLINE }}
          />
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}
