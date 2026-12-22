import { Link } from "@tanstack/react-router";
import { SectionCard } from "@/components/shared/admin/section-card";
import { ChevronDown, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { overviewOpenLabelOf } from "@/lib/analytics/overview/analytics-texts";
import { BASIS_POINTS, NO_VALUE } from "@/lib/analytics/overview/cells";
import { OVERVIEW_OPEN_ARROW } from "@/lib/analytics/overview/overview-texts";
import type { AnalyticsPeriodDays } from "@/lib/analytics/overview/traffic-types";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { cn } from "@/lib/shared/utils";
import { rankedLabelOf, rankedRowsOf, segmentsLabelOf, segmentsOf } from "./chart-data";
import type { RankedInput, SegmentInput } from "./chart-data";
import { InlineEmpty } from "./inline-empty";
import { OverviewColor } from "./overview-colors";
import { AlertSeverity, sparklinePointsOf, type OverviewAlert } from "./overview-logic";

export type ScreenPath =
  | "/admin/analytics/traffic"
  | "/admin/analytics/countries"
  | "/admin/analytics/sources"
  | "/admin/analytics/funnel"
  | "/admin/analytics/items"
  | "/admin/analytics/crawlers"
  | "/admin/analytics/consent";

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 40;
const SPARK_PAD = 4;
const DONUT_SIZE = 72;
const DONUT_STROKE = 14;
const DONUT_RADIUS = (DONUT_SIZE - DONUT_STROKE) / 2;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const MIN_FILL_PX = 6;

export function CardHeading({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: ReactNode;
  description?: string | undefined;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-areia-escura text-primary"
      >
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <h2
          className={cn(
            "font-display text-[22px] leading-tight font-medium text-foreground",
            description ? "" : "pt-1",
          )}
        >
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 text-[13px] leading-normal text-muted-foreground">{description}</p>
        ) : null}
      </div>
    </div>
  );
}

export function OverviewCard({
  title,
  description,
  icon: Icon,
  to,
  days,
  className,
  children,
}: {
  title: string;
  description?: string;
  icon: LucideIcon;
  to: ScreenPath;
  days: AnalyticsPeriodDays;
  className?: string;
  children: ReactNode;
}) {
  return (
    <SectionCard padding="lg" className={cn("flex flex-col", className)}>
      <CardHeading icon={Icon} title={title} description={description} />
      <div className="mt-5">{children}</div>
      <div className="mt-auto pt-2 text-right">
        <Link
          to={to}
          search={{ days }}
          aria-label={overviewOpenLabelOf(title)}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
        >
          {OVERVIEW_OPEN_ARROW}
        </Link>
      </div>
    </SectionCard>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  accessory,
}: {
  label: string;
  value: string;
  hint?: string | null;
  accessory?: ReactNode;
}) {
  return (
    <SectionCard
      as="div"
      padding="none"
      className="flex min-w-0 flex-[1_1_230px] items-end justify-between gap-3 px-6 py-5"
    >
      <div className="min-w-0">
        <dt className="text-[13px] font-medium text-muted-foreground">{label}</dt>
        <dd className="mt-1 font-display text-[44px] leading-[1.1] font-medium text-foreground">
          {value}
        </dd>
        {hint ? <dd className="mt-1 text-xs text-muted-foreground">{hint}</dd> : null}
      </div>
      {accessory}
    </SectionCard>
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <dl className="flex flex-wrap gap-4">{children}</dl>;
}

export function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  const points = useMemo(
    () => sparklinePointsOf(values, SPARK_WIDTH, SPARK_HEIGHT, SPARK_PAD),
    [values],
  );
  if (values.length < 2) return null;
  return (
    <svg
      width={SPARK_WIDTH}
      height={SPARK_HEIGHT}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      <polyline
        points={points}
        fill="none"
        stroke={OverviewColor.Human}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BotDonut({ shareBps, label }: { shareBps: number; label: string }) {
  const filled =
    (Math.min(Math.max(shareBps, 0), BASIS_POINTS) / BASIS_POINTS) * DONUT_CIRCUMFERENCE;
  const center = DONUT_SIZE / 2;
  return (
    <svg
      width={DONUT_SIZE}
      height={DONUT_SIZE}
      viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      <g transform={`rotate(-90 ${center} ${center})`} fill="none" strokeWidth={DONUT_STROKE}>
        <circle cx={center} cy={center} r={DONUT_RADIUS} stroke={OverviewColor.Human} />
        <circle
          cx={center}
          cy={center}
          r={DONUT_RADIUS}
          stroke={OverviewColor.Bot}
          strokeDasharray={`${filled} ${DONUT_CIRCUMFERENCE}`}
        />
      </g>
    </svg>
  );
}

const SEVERITY_STYLE: Record<AlertSeverity, { box: string; icon: string }> = {
  [AlertSeverity.Critical]: {
    box: "border-terracota/35 bg-terracota/10",
    icon: "text-primary",
  },
  [AlertSeverity.Warning]: {
    box: "border-amarelo/50 bg-amarelo/20",
    icon: "text-argila",
  },
  [AlertSeverity.Info]: {
    box: "border-azul/35 bg-azul/10",
    icon: "text-azul",
  },
};

export function AttentionCard({
  alert,
  days,
}: {
  alert: OverviewAlert;
  days: AnalyticsPeriodDays;
}) {
  const style = SEVERITY_STYLE[alert.severity];
  return (
    <div
      role="note"
      className={cn(
        "flex min-w-0 flex-[1_1_300px] flex-col gap-1.5 rounded-2xl border p-5",
        style.box,
      )}
    >
      <div className="flex items-center gap-2.5">
        <TriangleAlert className={cn("size-5 shrink-0", style.icon)} aria-hidden="true" />
        <strong className="text-[15px] leading-snug font-semibold text-foreground">
          {alert.title}
        </strong>
      </div>
      <p className="text-[13px] leading-relaxed text-foreground">{alert.body}</p>
      <Link
        to={alert.link.to}
        search={{ days }}
        className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
      >
        {alert.link.label}
      </Link>
    </div>
  );
}

const MAP_DOT_SIZE = 14;
const MAP_DOT_STEP = 17;
const MAP_DOT_ROWS: readonly (readonly number[])[] = [
  [2, 3, 8, 11, 12],
  [1, 2, 3, 4, 7, 8, 9, 11, 12, 13, 14, 15],
  [2, 3, 7, 8, 9, 10, 13, 14, 15],
  [7, 8, 12, 13, 14],
  [8, 13],
];
const MAP_WIDTH = 306;
const MAP_HEIGHT = 85;

export function MapDots() {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
      className="mx-auto mb-1 block h-auto w-[260px] max-w-[70%]"
    >
      {MAP_DOT_ROWS.flatMap((columns, row) =>
        columns.map((column) => (
          <rect
            key={`${row}-${column}`}
            x={column * MAP_DOT_STEP}
            y={row * MAP_DOT_STEP}
            width={MAP_DOT_SIZE}
            height={MAP_DOT_SIZE}
            rx={4}
            fill="var(--areia-escura)"
          />
        )),
      )}
    </svg>
  );
}

export function OverviewEmpty({
  icon: Icon,
  title,
  description,
  art,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  art?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 rounded-[14px] border border-dashed border-border bg-areia px-5 py-6 text-center">
      {art}
      <span
        aria-hidden="true"
        className="inline-flex size-[52px] items-center justify-center rounded-full border border-border bg-card text-primary"
      >
        <Icon className="size-6" />
      </span>
      <strong className="font-display text-lg leading-tight font-medium text-foreground">
        {title}
      </strong>
      {description ? (
        <p className="max-w-[46ch] text-sm leading-normal text-muted-foreground">{description}</p>
      ) : null}
      {children ? <div className="mt-1 w-full max-w-xs">{children}</div> : null}
    </div>
  );
}

export type ColoredItem = RankedInput & { color: string };

function BarFill({
  color,
  widthPercent,
  show,
}: {
  color: string;
  widthPercent: number;
  show: boolean;
}) {
  if (!show) return null;
  return (
    <span
      className="absolute inset-y-0 left-0 rounded-full"
      style={{ width: `${widthPercent}%`, minWidth: MIN_FILL_PX, backgroundColor: color }}
    />
  );
}

export function ColorBars({
  items,
  limit,
  emptyText,
  labelWidth = "8rem",
  valueWidth = "3.5rem",
  textByKey,
  hideMaskedFill = false,
}: {
  items: readonly ColoredItem[];
  limit?: number;
  emptyText: string;
  labelWidth?: string;
  valueWidth?: string;
  textByKey?: ReadonlyMap<string, string>;
  hideMaskedFill?: boolean;
}) {
  const rows = useMemo(() => rankedRowsOf(items, limit), [items, limit]);
  const colorOf = useMemo(() => new Map(items.map((item) => [item.key, item.color])), [items]);
  if (rows.length === 0) return <InlineEmpty text={emptyText} />;
  return (
    <ol aria-label={rankedLabelOf(rows)}>
      {rows.map((row) => (
        <li
          key={row.key}
          className="grid min-h-9 items-center gap-3 text-[13px]"
          style={{ gridTemplateColumns: `minmax(0, ${labelWidth}) 1fr ${valueWidth}` }}
        >
          <span className="leading-tight text-foreground">{row.label}</span>
          <span aria-hidden="true" className="relative block h-3.5 rounded-full bg-areia-escura">
            <BarFill
              color={colorOf.get(row.key) ?? OverviewColor.Neutral}
              widthPercent={row.widthPercent}
              show={(row.masked && !hideMaskedFill) || row.widthPercent > 0}
            />
          </span>
          <span className="text-right font-semibold tabular-nums text-foreground">
            {row.masked ? row.text : (textByKey?.get(row.key) ?? row.text)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export type ColoredSegment = SegmentInput & { color: string };

export function SourceBreakdown({
  items,
  emptyText,
}: {
  items: readonly ColoredSegment[];
  emptyText: string;
}) {
  const rows = useMemo(() => segmentsOf(items), [items]);
  const colorOf = useMemo(() => new Map(items.map((item) => [item.key, item.color])), [items]);
  const listId = useId();
  if (rows.length === 0) return <InlineEmpty text={emptyText} />;
  return (
    <div>
      <div
        role="img"
        aria-label={segmentsLabelOf(rows)}
        aria-describedby={listId}
        className="flex h-4 gap-0.5 overflow-hidden rounded-lg"
      >
        {rows.map((row) => (
          <span
            key={row.key}
            className="block h-full"
            style={{
              width: `${row.widthPercent}%`,
              minWidth: row.masked || row.widthPercent > 0 ? MIN_FILL_PX : 0,
              backgroundColor: colorOf.get(row.key) ?? OverviewColor.Neutral,
            }}
          />
        ))}
      </div>
      <ul id={listId} className="mt-3">
        {rows.map((row) => (
          <li key={row.key} className="flex min-h-7 items-center gap-2.5 text-[13px]">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: colorOf.get(row.key) ?? OverviewColor.Neutral }}
            />
            <span className="flex-1">{row.label}</span>
            <span className="font-semibold tabular-nums">{row.text}</span>
            <span className="w-14 text-right text-muted-foreground tabular-nums">
              {row.shareText ?? NO_VALUE}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type SegmentOption<T extends string> = { value: T; label: string; icon?: LucideIcon };

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  tabs = false,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  tabs?: boolean;
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <div
        role={tabs ? "tablist" : "group"}
        aria-label={label}
        className="inline-flex gap-1 rounded-xl bg-areia-escura p-1"
      >
        {options.map((option) => {
          const active = option.value === value;
          const Icon = option.icon;
          const button = (
            <button
              key={option.value}
              type="button"
              {...(tabs ? { role: "tab", "aria-selected": active } : { "aria-pressed": active })}
              {...(Icon ? { "aria-label": option.label } : {})}
              onClick={() => onChange(option.value)}
              className={cn(
                "h-9 min-w-11 rounded-[9px] px-3.5 text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                Icon && "inline-flex items-center justify-center",
                active
                  ? "bg-card font-semibold text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {Icon ? <Icon aria-hidden="true" className="size-4" /> : option.label}
            </button>
          );
          return Icon ? (
            <Tooltip key={option.value}>
              <TooltipTrigger asChild>{button}</TooltipTrigger>
              <TooltipContent>{option.label}</TooltipContent>
            </Tooltip>
          ) : (
            button
          );
        })}
      </div>
    </TooltipProvider>
  );
}

export const AlertTone = {
  Critical: "critical",
  Warning: "warning",
} as const;
export type AlertTone = (typeof AlertTone)[keyof typeof AlertTone];

const ALERT_TONE_STYLE: Record<AlertTone, { box: string; icon: string }> = {
  [AlertTone.Critical]: { box: "border-terracota/35 bg-terracota/10", icon: "text-primary" },
  [AlertTone.Warning]: { box: "border-amarelo/50 bg-amarelo/20", icon: "text-argila" },
};

export const ALERT_BUTTON_CLASS =
  "inline-flex h-11 items-center rounded-xl px-4 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const ALERT_PRIMARY_CLASS = `${ALERT_BUTTON_CLASS} bg-primary font-semibold text-primary-foreground hover:bg-primary/90`;
export const ALERT_SECONDARY_CLASS = `${ALERT_BUTTON_CLASS} border border-border bg-card font-medium text-foreground hover:bg-areia-escura`;

export function AlertCard({
  tone,
  title,
  text,
  actions,
}: {
  tone: AlertTone;
  title: string;
  text: string;
  actions: ReactNode;
}) {
  const style = ALERT_TONE_STYLE[tone];
  return (
    <div
      role="note"
      className={cn("flex flex-wrap items-center gap-4 rounded-2xl border px-6 py-5", style.box)}
    >
      <TriangleAlert className={cn("size-7 shrink-0", style.icon)} aria-hidden="true" />
      <div className="min-w-0 flex-[1_1_360px]">
        <strong className="text-base font-semibold text-foreground">{title}</strong>
        <p className="mt-1 text-sm leading-relaxed text-foreground">{text}</p>
      </div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}

export function DataAccordionCard({
  icon: Icon,
  title,
  countLabel,
  className,
  compact = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  countLabel: string;
  className?: string;
  compact?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <SectionCard padding="lg" className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span
          className={cn(
            "inline-flex items-center gap-3 font-display font-medium text-foreground",
            compact ? "text-xl" : "text-[22px]",
          )}
        >
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-areia-escura text-primary"
          >
            <Icon className="size-5" />
          </span>
          {title}
        </span>
        <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
          {countLabel}
          <ChevronDown
            className={cn(
              "size-[18px] transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </span>
      </button>
      <div id={panelId} hidden={!open} className="pt-3">
        {open ? children : null}
      </div>
    </SectionCard>
  );
}

export const StripTone = { Info: "info", Warning: "warning" } as const;
export type StripTone = (typeof StripTone)[keyof typeof StripTone];

const STRIP_STYLE: Record<StripTone, { box: string; icon: string }> = {
  [StripTone.Info]: { box: "border-azul/35 bg-azul/10", icon: "text-azul" },
  [StripTone.Warning]: { box: "border-amarelo/50 bg-amarelo/20", icon: "text-argila" },
};

export const STRIP_LINK_CLASS =
  "inline-flex min-h-11 items-center text-sm font-medium text-primary no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function NoticeStrip({
  tone,
  children,
  action,
}: {
  tone: StripTone;
  children: ReactNode;
  action?: ReactNode;
}) {
  const style = STRIP_STYLE[tone];
  const Icon = tone === StripTone.Info ? Info : TriangleAlert;
  return (
    <div
      role="note"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2.5",
        style.box,
      )}
    >
      <Icon className={cn("size-5 shrink-0", style.icon)} aria-hidden="true" />
      <p className="min-w-0 flex-[1_1_320px] text-sm text-foreground">{children}</p>
      {action}
    </div>
  );
}
