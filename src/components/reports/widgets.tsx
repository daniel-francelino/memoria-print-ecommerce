import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { InfoTip } from "@/components/admin/info-tip";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/format";

export const percent = (value: number | null) =>
  value === null
    ? "—"
    : `${new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 }).format(value)} %`;

/**
 * One indicator: icon, label, value and note. The definition sits in an info tooltip beside the label
 * (hover, focus or tap), so the card stays short without hiding what the number means.
 */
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
        {Icon ? <Icon className="size-4 shrink-0" aria-hidden="true" /> : null}
        {label}
        <InfoTip label={`Sobre: ${typeof label === "string" ? label : "este indicador"}`}>
          {definition}
        </InfoTip>
      </p>
      <p className="text-2xl font-medium text-foreground">{value}</p>
      {delta ? <p className="text-xs text-foreground">{delta}</p> : null}
      {note ? <p className="text-xs text-foreground">{note}</p> : null}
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

/** A line that offers the long explanation of a report in a tooltip instead of a paragraph. */
export function TabHint({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      Como ler este relatório
      <InfoTip label="Como ler este relatório">{children}</InfoTip>
    </p>
  );
}

/** Placeholder with the shape of a row of indicators. */
export function KpiGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className="h-28 w-full rounded-2xl" />
      ))}
    </div>
  );
}

/** Placeholder with the shape of a bar chart. */
export function ChartSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Carregando o gráfico">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}

/** Placeholder with the shape of a report table. */
export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      className="space-y-2 rounded-2xl border border-border bg-card p-3"
      role="status"
      aria-busy="true"
      aria-label="Carregando"
    >
      <Skeleton className="h-5 w-full" />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  );
}

/** Placeholder for a whole report: sections with a title, indicators and a chart. */
export function ReportSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-busy="true" aria-label="Calculando o relatório">
      {[4, 4, 3].map((count, section) => (
        <div key={section} className="space-y-3">
          <Skeleton className="h-7 w-44" />
          <KpiGridSkeleton count={count} />
          {section === 0 ? <ChartSkeleton /> : null}
        </div>
      ))}
    </div>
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
