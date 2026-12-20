import { useId, useMemo } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Tooltip, XAxis, YAxis } from "recharts";
import type { ChartConfig } from "@/components/shared/ui/chart";
import { ChartContainer } from "@/components/shared/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/shared/ui/toggle-group";
import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import {
  CHART_MODE_ABSOLUTE,
  CHART_MODE_LABEL,
  CHART_MODE_PERCENT,
  CHART_SMALL_NOTE,
  CHART_SMALL_TOOLTIP_SUFFIX,
} from "@/lib/analytics/overview/chart-texts";
import { CHART_OUTLINE, seriesStyleOf } from "./chart-colors";
import type { DayCell, StackMode, StackRow, StackSeries } from "./chart-data";
import { dayChartLabelOf, stackRowsOf } from "./chart-data";
import { ChartLegendRow } from "./chart-legend-row";
import { useReducedMotion } from "./use-reduced-motion";

const PATTERN_SIZE = 6;
const LABEL_STEP = 12;
const AXIS_MAX_TICKS = 8;

function Patterns({ id, series }: { id: string; series: readonly StackSeries[] }) {
  return (
    <defs>
      {series.map((item, index) => {
        const style = seriesStyleOf(index);
        return (
          <pattern
            key={item.key}
            id={`${id}-${item.key}`}
            width={PATTERN_SIZE}
            height={PATTERN_SIZE}
            patternUnits="userSpaceOnUse"
            patternTransform={style.pattern === "stripes" ? "rotate(45)" : undefined}
          >
            <rect width={PATTERN_SIZE} height={PATTERN_SIZE} style={{ fill: style.color }} />
            {style.pattern === "stripes" ? (
              <rect
                width={PATTERN_SIZE / 3}
                height={PATTERN_SIZE}
                style={{ fill: "var(--areia-clara)" }}
              />
            ) : null}
            {style.pattern === "dots" ? (
              <circle
                cx={PATTERN_SIZE / 2}
                cy={PATTERN_SIZE / 2}
                r={1}
                style={{ fill: CHART_OUTLINE }}
              />
            ) : null}
          </pattern>
        );
      })}
    </defs>
  );
}

type TipProps = {
  active?: boolean;
  payload?: { payload?: StackRow }[];
};

function DayTooltip({ active, payload, series }: TipProps & { series: readonly StackSeries[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="grid gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">{row.label}</p>
      {series.map((item) => (
        <p key={item.key} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{item.label}</span>
          <span className="font-mono tabular-nums">
            {row.texts[item.key]}
            {row.masked[item.key] ? (
              <span className="sr-only"> ({CHART_SMALL_TOOLTIP_SUFFIX})</span>
            ) : null}
          </span>
        </p>
      ))}
    </div>
  );
}

export function DayBarsChart({
  cells,
  series,
  mode,
  onModeChange,
  className,
}: {
  cells: readonly DayCell[];
  series: readonly StackSeries[];
  mode: StackMode;
  onModeChange?: (mode: StackMode) => void;
  className?: string;
}) {
  const patternId = `day-bars-${useId().replace(/:/g, "")}`;
  const reducedMotion = useReducedMotion();
  const rows = useMemo(() => stackRowsOf(cells, series, mode), [cells, series, mode]);
  const summary = useMemo(() => dayChartLabelOf(rows, cells), [rows, cells]);
  const config = useMemo<ChartConfig>(
    () =>
      Object.fromEntries(
        series.map((item, index) => [
          item.key,
          { label: item.label, color: seriesStyleOf(index).color },
        ]),
      ),
    [series],
  );
  const hasMasked = rows.some((row) => Object.values(row.masked).some(Boolean));

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <ChartLegendRow series={series} />
        {onModeChange ? (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={mode}
            aria-label={CHART_MODE_LABEL}
            onValueChange={(value) => {
              if (value === "absolute" || value === "percent") onModeChange(value);
            }}
          >
            <ToggleGroupItem value="absolute">{CHART_MODE_ABSOLUTE}</ToggleGroupItem>
            <ToggleGroupItem value="percent">{CHART_MODE_PERCENT}</ToggleGroupItem>
          </ToggleGroup>
        ) : null}
      </div>
      <div role="img" aria-label={summary}>
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart data={rows} accessibilityLayer margin={{ top: 16, right: 8, left: 0 }}>
            <Patterns id={patternId} series={series} />
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={AXIS_MAX_TICKS * 4}
            />
            <YAxis
              width={40}
              tickLine={false}
              axisLine={false}
              unit={mode === "percent" ? "%" : ""}
              domain={mode === "percent" ? [0, 100] : [0, "auto"]}
              allowDecimals={false}
            />
            <Tooltip
              content={<DayTooltip series={series} />}
              cursor={{ fill: "var(--areia-escura)" }}
            />
            {series.map((item, index) => (
              <Bar
                key={item.key}
                dataKey={(row: StackRow) => row.plotted[item.key] ?? 0}
                name={item.label}
                stackId="day"
                fill={`url(#${patternId}-${item.key})`}
                stroke={CHART_OUTLINE}
                strokeWidth={0.5}
                isAnimationActive={!reducedMotion}
              >
                <LabelList
                  content={(props) => {
                    const {
                      x,
                      y,
                      width,
                      index: rowIndex,
                    } = props as {
                      x?: number;
                      y?: number;
                      width?: number;
                      index?: number;
                    };
                    const row = rowIndex === undefined ? undefined : rows[rowIndex];
                    if (!row?.masked[item.key] || x === undefined || y === undefined) return null;
                    return (
                      <text
                        x={x + (width ?? 0) / 2}
                        y={y - 2 - index * LABEL_STEP}
                        textAnchor="middle"
                        fontSize={9}
                        style={{ fill: "var(--tinta)" }}
                        aria-hidden="true"
                      >
                        {SMALL_CELL_TEXT}
                      </text>
                    );
                  }}
                />
              </Bar>
            ))}
          </BarChart>
        </ChartContainer>
      </div>
      {hasMasked ? <p className="mt-1 text-xs text-muted-foreground">{CHART_SMALL_NOTE}</p> : null}
    </div>
  );
}
