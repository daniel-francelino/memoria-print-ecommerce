import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  BarChart as RechartsBarChart,
  ReferenceDot,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartContainer } from "@/components/ui/chart";
import { formatMoney } from "@/lib/format";

/**
 * Colors come from the brand tokens (never new hues). Series that share a chart are always in this order:
 * the first is the headline, the others stay clearly apart (blue/terracotta/clay have a large distance even
 * for colour-blind readers). Text and axes wear the ink tokens, never the series colour.
 */
export const SERIES = {
  sales: "var(--terracota)",
  money: "var(--azul)",
  cost: "var(--argila)",
  expenses: "var(--amarelo)",
  result: "var(--cacto)",
  previous: "var(--tinta-suave)",
  ink: "var(--tinta)",
} as const;

const compactMoney = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  maximumFractionDigits: 1,
});
/** Money in cents on an axis: «1,2 mil €». */
const axisMoney = (cents: number) => compactMoney.format(cents / 100);
export const formatCount = (value: number) => new Intl.NumberFormat("pt-PT").format(value);

type Row = Record<string, string | number | null | undefined>;

/** The tooltip of every chart: the value leads, the series name follows, a short line keys the colour. */
function Tip({
  active,
  payload,
  label,
  names,
  format,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number; color?: string }[];
  label?: string | number;
  names: Record<string, string>;
  format: (value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="grid min-w-36 gap-1.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <div className="text-muted-foreground">{label}</div>
      {payload.map((item) => (
        <div key={String(item.dataKey)} className="flex items-center gap-2">
          <span
            className="h-0.5 w-3 shrink-0 rounded-full"
            style={{ background: item.color }}
            aria-hidden="true"
          />
          <span className="font-medium text-foreground">{format(Number(item.value ?? 0))}</span>
          <span className="text-muted-foreground">{names[String(item.dataKey)] ?? ""}</span>
        </div>
      ))}
    </div>
  );
}

/** A chart with a title, an optional legend and the table with the same numbers, for who prefers it. */
export function ChartFrame({
  title,
  description,
  legend,
  children,
  tableHead,
  tableRows,
}: {
  title: string;
  description?: string;
  legend?: { label: string; color: string; dashed?: boolean }[] | undefined;
  children: ReactNode;
  tableHead: string[];
  tableRows: string[][];
}) {
  return (
    <figure className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <figcaption className="space-y-0.5">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </figcaption>
      {legend && legend.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block w-4"
                style={
                  item.dashed
                    ? { borderTop: `2px dashed ${item.color}` }
                    : { height: 4, borderRadius: 2, background: item.color }
                }
              />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground">
          Ver tabela equivalente
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                {tableHead.map((cell, index) => (
                  <th
                    key={cell}
                    scope="col"
                    className={
                      index === 0 ? "py-1 pr-2 font-medium" : "py-1 text-right font-medium"
                    }
                  >
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((cells) => (
                <tr key={cells[0]} className="border-t border-border">
                  {cells.map((cell, index) => (
                    <td
                      key={index}
                      className={
                        index === 0
                          ? "py-1 pr-2 text-foreground"
                          : "py-1 text-right text-foreground"
                      }
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

const GRID = "var(--border)";
const AXIS = { fontSize: 11, fill: "var(--tinta-suave)" };

/**
 * Trend over time: an area for the headline series, an optional dashed line for the previous period, the
 * best period marked with its value. Hover shows every series at that position.
 */
export function TrendChart({
  points,
  valueLabel,
  previousLabel = "Período anterior",
  color = SERIES.sales,
  format = formatMoney,
  axisFormat = axisMoney,
}: {
  points: { label: string; value: number; previous?: number | null }[];
  valueLabel: string;
  previousLabel?: string;
  color?: string;
  format?: (value: number) => string;
  axisFormat?: (value: number) => string;
}) {
  const hasPrevious = points.some((point) => point.previous !== undefined);
  const best = points.reduce<(typeof points)[number] | null>(
    (top, point) => (top === null || point.value > top.value ? point : top),
    null,
  );
  const names = { value: valueLabel, previous: previousLabel };
  return (
    <ChartContainer
      config={{}}
      className="aspect-auto h-64 w-full"
      role="img"
      aria-label={`${valueLabel} por período, ${points.length} períodos. A tabela abaixo tem os mesmos valores.`}
    >
      <AreaChart data={points} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          minTickGap={16}
          tickMargin={8}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          width={56}
          tickFormatter={axisFormat}
        />
        <Tooltip
          cursor={{ stroke: SERIES.previous, strokeWidth: 1 }}
          content={<Tip names={names} format={format} />}
        />
        <Area
          type="monotone"
          dataKey="value"
          stroke={color}
          strokeWidth={2}
          fill={color}
          fillOpacity={0.14}
          dot={
            points.length <= 31
              ? { r: 3, fill: color, stroke: "var(--card)", strokeWidth: 2 }
              : false
          }
          activeDot={{ r: 5, fill: color, stroke: "var(--card)", strokeWidth: 2 }}
          isAnimationActive={false}
        />
        {hasPrevious ? (
          <Line
            type="monotone"
            dataKey="previous"
            stroke={SERIES.previous}
            strokeWidth={2}
            strokeDasharray="5 4"
            dot={false}
            activeDot={{ r: 4, fill: SERIES.previous, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ) : null}
        {best && best.value > 0 ? (
          <ReferenceDot
            x={best.label}
            y={best.value}
            r={0}
            label={{
              value: format(best.value),
              position: "top",
              fontSize: 11,
              fill: "var(--tinta)",
            }}
          />
        ) : null}
      </AreaChart>
    </ChartContainer>
  );
}

/**
 * Ranking: horizontal bars, longest first, each with its value written at the end. The magnitude is the
 * message, so every bar shares one colour; `negativeColor` marks losses when values can be below zero.
 */
export function RankedBars({
  rows,
  valueLabel,
  color = SERIES.sales,
  negativeColor = SERIES.cost,
  format = formatMoney,
}: {
  rows: { label: string; value: number }[];
  valueLabel: string;
  color?: string;
  negativeColor?: string;
  format?: (value: number) => string;
}) {
  const height = Math.max(rows.length * 34 + 16, 80);
  const short = (text: string) => (text.length > 26 ? `${text.slice(0, 25)}…` : text);
  const hasNegative = rows.some((row) => row.value < 0);
  return (
    <ChartContainer
      config={{}}
      className="aspect-auto w-full"
      style={{ height }}
      role="img"
      aria-label={`${valueLabel}: ${rows.length} itens. A tabela abaixo tem os mesmos valores.`}
    >
      <RechartsBarChart
        data={rows}
        layout="vertical"
        margin={{ top: 4, right: 72, bottom: 4, left: 0 }}
        barCategoryGap={8}
      >
        <XAxis type="number" hide domain={hasNegative ? ["auto", "auto"] : [0, "auto"]} />
        <YAxis
          type="category"
          dataKey="label"
          tickLine={false}
          axisLine={false}
          width={150}
          tick={{ ...AXIS, fill: "var(--tinta)" }}
          tickFormatter={short}
        />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={<Tip names={{ value: valueLabel }} format={format} />}
        />
        <Bar
          dataKey="value"
          radius={[0, 4, 4, 0]}
          barSize={18}
          isAnimationActive={false}
          fill={color}
        >
          {rows.map((row) => (
            <Cell key={row.label} fill={row.value < 0 ? negativeColor : color} />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            formatter={(value: number) => format(value)}
            style={{ fontSize: 11, fill: "var(--tinta)" }}
          />
        </Bar>
      </RechartsBarChart>
    </ChartContainer>
  );
}

/**
 * Cash in and out per period: received (up) and refunded (down) as columns, the net as a line. A zero
 * baseline makes the direction of the money readable at a glance.
 */
export function FlowChart({
  points,
}: {
  points: { label: string; received: number; refunded: number; net: number }[];
}) {
  const data = points.map((point) => ({ ...point, refundedDown: -point.refunded }));
  const names = { received: "Recebido", refundedDown: "Reembolsado", net: "Líquido" };
  return (
    <ChartContainer
      config={{}}
      className="aspect-auto h-64 w-full"
      role="img"
      aria-label="Dinheiro recebido e reembolsado por período. A tabela abaixo tem os mesmos valores."
    >
      <ComposedChart
        data={data}
        margin={{ top: 16, right: 8, bottom: 0, left: 0 }}
        stackOffset="sign"
      >
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          tick={AXIS}
          minTickGap={16}
          tickMargin={8}
        />
        <YAxis tickLine={false} axisLine={false} tick={AXIS} width={56} tickFormatter={axisMoney} />
        <Tooltip
          cursor={{ fill: "var(--muted)" }}
          content={<Tip names={names} format={(value) => formatMoney(Math.abs(value))} />}
        />
        <Bar
          dataKey="received"
          fill={SERIES.money}
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
        <Bar
          dataKey="refundedDown"
          fill={SERIES.cost}
          radius={[0, 0, 4, 4]}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="net"
          stroke={SERIES.ink}
          strokeWidth={2}
          dot={{ r: 3, fill: SERIES.ink, stroke: "var(--card)", strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  );
}

/**
 * Where each euro of sales went: cost of production, operating expenses and what is left. One bar, three
 * segments separated by a gap, each labelled directly. A result below zero is said in words.
 */
export function CompositionBar({
  netCents,
  costCents,
  expensesCents,
}: {
  netCents: number;
  costCents: number;
  expensesCents: number;
}) {
  const spent = costCents + expensesCents;
  const total = Math.max(netCents, spent, 1);
  const left = netCents - spent;
  const parts = [
    { label: "Custo de produção", value: costCents, color: SERIES.cost },
    { label: "Despesas operacionais", value: expensesCents, color: SERIES.expenses },
    ...(left > 0 ? [{ label: "Resultado", value: left, color: SERIES.result }] : []),
  ].filter((part) => part.value > 0);
  const share = (value: number) =>
    `${new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 0 }).format((value / total) * 100)} %`;

  return (
    <div className="space-y-3">
      <div
        className="flex h-9 w-full gap-0.5 overflow-hidden rounded-lg"
        role="img"
        aria-label={parts.map((part) => `${part.label}: ${formatMoney(part.value)}`).join(", ")}
      >
        {parts.map((part) => (
          <div
            key={part.label}
            className="h-full min-w-1 first:rounded-l-lg last:rounded-r-lg"
            style={{ width: `${(part.value / total) * 100}%`, background: part.color }}
            title={`${part.label}: ${formatMoney(part.value)}`}
          />
        ))}
      </div>
      <ul className="grid gap-2 text-sm sm:grid-cols-3">
        {parts.map((part) => (
          <li key={part.label} className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className="mt-1.5 h-0.5 w-3 shrink-0 rounded-full"
              style={{ background: part.color, height: 4 }}
            />
            <span>
              <span className="block text-xs text-muted-foreground">{part.label}</span>
              <span className="font-medium text-foreground">{formatMoney(part.value)}</span>
              <span className="text-xs text-muted-foreground"> · {share(part.value)}</span>
            </span>
          </li>
        ))}
      </ul>
      {left < 0 ? (
        <p className="text-xs text-foreground">
          Custos e despesas passaram as vendas em {formatMoney(-left)}: o resultado do período é
          negativo.
        </p>
      ) : null}
    </div>
  );
}
