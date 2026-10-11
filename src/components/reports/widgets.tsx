import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { formatMoney } from "@/lib/format";

export const percent = (value: number | null) =>
  value === null
    ? "—"
    : `${new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 }).format(value)} %`;

/** One indicator: value, unit/period and its definition, always visible (never only on hover). */
export function Kpi({
  label,
  value,
  definition,
  note,
  delta,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  definition: string;
  note?: ReactNode;
  delta?: ReactNode;
  /** Icon before the label. */
  icon?: LucideIcon;
}) {
  return (
    <div className="space-y-1 rounded-2xl border border-border bg-card p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
        {label}
      </p>
      <p className="text-2xl font-medium text-foreground">{value}</p>
      {delta ? <p className="text-xs text-foreground">{delta}</p> : null}
      {note ? <p className="text-xs text-foreground">{note}</p> : null}
      <p className="text-xs text-muted-foreground">{definition}</p>
    </div>
  );
}

/** Change against the previous period; no percentage when there is nothing to compare with. */
export function Delta({ current, previous }: { current: number; previous: number | null }) {
  if (previous === null) return null;
  if (previous === 0) return <span>Sem base de comparação</span>;
  const change = ((current - previous) / Math.abs(previous)) * 100;
  const sign = change > 0 ? "+" : "";
  return (
    <span>
      {sign}
      {new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 }).format(change)} % face ao
      período anterior ({formatMoney(previous)})
    </span>
  );
}

export type BarDatum = { label: string; value: number; extra?: string };

/**
 * Horizontal-free column chart drawn with plain elements. The bars carry their value as text and the same
 * numbers are available in the table below, so nothing depends on colour or on hovering.
 */
export function BarChart({
  data,
  title,
  valueLabel,
  format = formatMoney,
}: {
  data: BarDatum[];
  title: string;
  valueLabel: string;
  format?: (value: number) => string;
}) {
  const max = Math.max(...data.map((item) => Math.abs(item.value)), 1);
  return (
    <figure className="space-y-3">
      <figcaption className="text-sm font-medium text-foreground">{title}</figcaption>
      <div
        role="img"
        aria-label={`${title}: ${data.length} períodos. A tabela abaixo tem os mesmos valores.`}
        className="flex h-40 items-end gap-1 overflow-x-auto rounded-xl border border-border bg-background p-3"
      >
        {data.map((item) => (
          <div key={item.label} className="flex h-full min-w-4 flex-1 flex-col justify-end">
            <div
              className="w-full rounded-t bg-primary"
              style={{
                height: `${Math.max((Math.abs(item.value) / max) * 100, item.value === 0 ? 0 : 3)}%`,
              }}
              title={`${item.label}: ${format(item.value)}`}
            />
          </div>
        ))}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Ver tabela equivalente</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="py-1 pr-2 font-medium">
                  Período
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {valueLabel}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => (
                <tr key={item.label} className="border-t border-border">
                  <td className="py-1 pr-2 text-foreground">{item.label}</td>
                  <td className="py-1 text-right text-foreground">
                    {format(item.value)}
                    {item.extra ? (
                      <span className="text-xs text-muted-foreground"> · {item.extra}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      className="rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
      role="note"
    >
      {children}
    </p>
  );
}
