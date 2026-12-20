import { useMemo } from "react";
import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { CHART_SMALL_NOTE } from "@/lib/analytics/overview/chart-texts";
import { OVERVIEW_TRAFFIC_NO_RECORD } from "@/lib/analytics/overview/overview-texts";
import { TRAFFIC_SERIES_BOTS, TRAFFIC_SERIES_HUMANS } from "@/lib/analytics/overview/traffic-texts";
import { dayChartLabelOf, stackRowsOf, type DayCell, type StackMode } from "./chart-data";
import { OverviewColor } from "./overview-colors";
import type { BotPeak } from "./overview-logic";
import { BOTS_KEY, HUMANS_KEY, TRAFFIC_SERIES } from "./overview-traffic-series";

const VIEW_WIDTH = 780;
const VIEW_HEIGHT = 262;
const PLOT_LEFT = 56;
const PLOT_RIGHT = 756;
const PLOT_TOP = 24;
const PLOT_BOTTOM = 224;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;
const BAR_MAX_WIDTH = 30;
const BAR_FILL_RATIO = 0.64;
const BAR_RADIUS = 3;
const TICK_COUNT = 3;
const PERCENT_TICK_COUNT = 4;
const PERCENT_TOP = 100;
const LABEL_MIN_GAP = 36;
const GAP_BOX_HEIGHT = 140;
const GAP_TEXT_MIN_WIDTH = 64;
const GAP_RADIUS = 8;
const GAP_DASH = "4 4";
const NICE_STEPS = [1, 2, 2.5, 5, 10];
const ANNOTATION_GAP = 8;
const ANNOTATION_MIN_ROOM = 150;
const SMALL_LABEL_STEP = 12;
const MONTH_LOCALE = "pt-BR";

const niceStepOf = (raw: number) => {
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const factor = NICE_STEPS.find((step) => step * magnitude >= raw) ?? 10;
  return factor * magnitude;
};

const dayOfMonthOf = (day: string) => day.slice(-2);

const monthLabelOf = (cells: readonly DayCell[]) => {
  const first = cells[0]?.day;
  const last = cells[cells.length - 1]?.day;
  if (!first || !last) return "";
  const format = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(MONTH_LOCALE, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  const from = format(first);
  const to = format(last);
  return from === to ? from : `${from} – ${to}`;
};

type Gap = { start: number; end: number };

const gapsOf = (missing: readonly boolean[]): Gap[] => {
  const gaps: Gap[] = [];
  missing.forEach((isMissing, index) => {
    if (!isMissing) return;
    const last = gaps[gaps.length - 1];
    if (last && last.end === index - 1) last.end = index;
    else gaps.push({ start: index, end: index });
  });
  return gaps;
};

export function TrafficLegend() {
  return (
    <ul className="flex flex-wrap gap-4 text-[13px] text-foreground">
      {[
        { key: HUMANS_KEY, label: TRAFFIC_SERIES_HUMANS, color: OverviewColor.Human },
        { key: BOTS_KEY, label: TRAFFIC_SERIES_BOTS, color: OverviewColor.Bot },
      ].map((item) => (
        <li key={item.key} className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3 rounded-[3px]"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function OverviewTrafficChart({
  cells,
  peak,
  mode = "absolute",
}: {
  cells: readonly DayCell[];
  peak: BotPeak | null;
  mode?: StackMode;
}) {
  const rows = useMemo(() => stackRowsOf(cells, TRAFFIC_SERIES, mode), [cells, mode]);
  const percent = mode === "percent";
  const tickCount = percent ? PERCENT_TICK_COUNT : TICK_COUNT;
  const summary = useMemo(() => dayChartLabelOf(rows, cells), [rows, cells]);
  const hasMasked = rows.some((row) => Object.values(row.masked).some(Boolean));
  const geometry = useMemo(() => {
    const count = Math.max(rows.length, 1);
    const slot = (PLOT_RIGHT - PLOT_LEFT) / count;
    const barWidth = Math.min(BAR_MAX_WIDTH, slot * BAR_FILL_RATIO);
    const peakTotal = Math.max(
      0,
      ...rows.map((row) => (row.plotted[HUMANS_KEY] ?? 0) + (row.plotted[BOTS_KEY] ?? 0)),
    );
    const step = percent
      ? PERCENT_TOP / PERCENT_TICK_COUNT
      : niceStepOf(Math.max(peakTotal, TICK_COUNT) / TICK_COUNT);
    const top = percent ? PERCENT_TOP : step * TICK_COUNT;
    return { slot, barWidth, step, top };
  }, [rows, percent]);
  const { slot, barWidth, step, top } = geometry;
  const yOf = (value: number) => PLOT_BOTTOM - (value / top) * PLOT_HEIGHT;
  const xOf = (index: number) => PLOT_LEFT + index * slot + (slot - barWidth) / 2;
  const labelEvery = Math.max(1, Math.ceil(LABEL_MIN_GAP / slot));
  const gaps = useMemo(() => gapsOf(rows.map((row) => row.missing)), [rows]);
  const peakIndex = peak ? rows.findIndex((row) => row.day === peak.day) : -1;

  return (
    <div>
      <TrafficLegend />
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="img"
        aria-label={summary}
        className="mt-4 block h-auto w-full"
      >
        {Array.from({ length: tickCount + 1 }, (_, index) => {
          const value = index * step;
          const y = yOf(value);
          return (
            <g key={value}>
              <line
                x1={PLOT_LEFT}
                x2={PLOT_RIGHT}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text
                x={PLOT_LEFT - 10}
                y={y + 4}
                textAnchor="end"
                fontSize={12}
                fill="var(--tinta-suave)"
              >
                {percent ? `${value}%` : value}
              </text>
            </g>
          );
        })}
        {gaps.map((gap) => {
          const x = PLOT_LEFT + gap.start * slot + 2;
          const width = (gap.end - gap.start + 1) * slot - 4;
          return (
            <g key={`gap-${gap.start}`}>
              <rect
                x={x}
                y={PLOT_BOTTOM - GAP_BOX_HEIGHT}
                width={width}
                height={GAP_BOX_HEIGHT}
                rx={GAP_RADIUS}
                fill="none"
                stroke="var(--tinta-suave)"
                strokeDasharray={GAP_DASH}
                strokeOpacity={0.7}
              />
              {width >= GAP_TEXT_MIN_WIDTH ? (
                <text
                  x={x + width / 2}
                  y={PLOT_BOTTOM - 12}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--tinta-suave)"
                >
                  {OVERVIEW_TRAFFIC_NO_RECORD}
                </text>
              ) : null}
            </g>
          );
        })}
        {rows.map((row, index) => {
          const x = xOf(index);
          const humans = row.plotted[HUMANS_KEY] ?? 0;
          const bots = row.plotted[BOTS_KEY] ?? 0;
          const humansHeight = (humans / top) * PLOT_HEIGHT;
          const botsHeight = (bots / top) * PLOT_HEIGHT;
          const stackTop = PLOT_BOTTOM - humansHeight - botsHeight;
          return (
            <g key={row.day}>
              <title>
                {row.missing
                  ? `${row.label}: ${OVERVIEW_TRAFFIC_NO_RECORD}`
                  : `${row.label}: ${TRAFFIC_SERIES_HUMANS} ${row.texts[HUMANS_KEY]}, ${TRAFFIC_SERIES_BOTS} ${row.texts[BOTS_KEY]}`}
              </title>
              {humansHeight > 0 ? (
                <rect
                  x={x}
                  y={PLOT_BOTTOM - humansHeight}
                  width={barWidth}
                  height={humansHeight}
                  rx={BAR_RADIUS}
                  fill={OverviewColor.Human}
                />
              ) : null}
              {botsHeight > 0 ? (
                <rect
                  x={x}
                  y={stackTop}
                  width={barWidth}
                  height={botsHeight}
                  rx={BAR_RADIUS}
                  fill={OverviewColor.Bot}
                />
              ) : null}
              {TRAFFIC_SERIES.map((item, seriesIndex) =>
                row.masked[item.key] ? (
                  <text
                    key={item.key}
                    x={x + barWidth / 2}
                    y={stackTop - 4 - seriesIndex * SMALL_LABEL_STEP}
                    textAnchor="middle"
                    fontSize={10}
                    fill="var(--foreground)"
                    aria-hidden="true"
                  >
                    {SMALL_CELL_TEXT}
                  </text>
                ) : null,
              )}
              {index % labelEvery === 0 ? (
                <text
                  x={x + barWidth / 2}
                  y={PLOT_BOTTOM + 20}
                  textAnchor="middle"
                  fontSize={12}
                  fill="var(--tinta-suave)"
                >
                  {dayOfMonthOf(row.day)}
                </text>
              ) : null}
            </g>
          );
        })}
        {peak && peakIndex >= 0 ? (
          <PeakLabel
            text={peak.text}
            barX={xOf(peakIndex)}
            barWidth={barWidth}
            y={
              yOf(
                (rows[peakIndex]?.plotted[HUMANS_KEY] ?? 0) +
                  (rows[peakIndex]?.plotted[BOTS_KEY] ?? 0),
              ) + 6
            }
          />
        ) : null}
        <text x={PLOT_LEFT} y={VIEW_HEIGHT - 2} fontSize={12} fill="var(--tinta-suave)">
          {monthLabelOf(cells)}
        </text>
      </svg>
      {hasMasked ? <p className="mt-1 text-xs text-muted-foreground">{CHART_SMALL_NOTE}</p> : null}
    </div>
  );
}

function PeakLabel({
  text,
  barX,
  barWidth,
  y,
}: {
  text: string;
  barX: number;
  barWidth: number;
  y: number;
}) {
  const leftRoom = barX - PLOT_LEFT;
  const alignEnd = leftRoom >= ANNOTATION_MIN_ROOM;
  return (
    <text
      x={alignEnd ? barX - ANNOTATION_GAP : barX + barWidth + ANNOTATION_GAP}
      y={y}
      textAnchor={alignEnd ? "end" : "start"}
      fontSize={13}
      fontWeight={600}
      fill="var(--terracota-escura)"
      aria-hidden="true"
    >
      {text}
    </text>
  );
}
