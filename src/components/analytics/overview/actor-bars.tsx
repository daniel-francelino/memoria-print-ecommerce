import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { ACTOR_LABEL, KIND_LABEL } from "@/lib/analytics/overview/analytics-texts";
import {
  crawlersSegmentLabelOf,
  CRAWLERS_LEGEND_LABEL,
} from "@/lib/analytics/overview/crawlers-texts";
import { BOT_ACTORS, type CrawlerRow } from "@/lib/analytics/overview/derive";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { cn } from "@/lib/shared/utils";
import { maskedTotalText } from "./chart-data";
import { actorScaleOf, segmentsOfRow, type ActorSegment } from "./actor-bars-logic";
import { ACTOR_COLOR } from "./overview-colors";

const MARKER_PX = 6;

export function ActorLegend() {
  return (
    <ul aria-label={CRAWLERS_LEGEND_LABEL} className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {BOT_ACTORS.map((actor) => (
        <li key={actor} className="flex items-center gap-1.5 text-muted-foreground">
          <span
            aria-hidden="true"
            className="inline-block size-3 rounded-[3px]"
            style={{ backgroundColor: ACTOR_COLOR[actor] }}
          />
          {ACTOR_LABEL[actor]}
        </li>
      ))}
    </ul>
  );
}

function SegmentBlock({ segment }: { segment: ActorSegment }) {
  const label = crawlersSegmentLabelOf(
    segment.label,
    segment.masked ? SMALL_CELL_TEXT : segment.text,
    segment.share,
  );
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="img"
            tabIndex={0}
            aria-label={label}
            className={cn(
              "block h-full shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              segment.masked ? "rounded-[3px] border border-dashed" : "rounded-[3px]",
            )}
            style={
              segment.masked
                ? { width: MARKER_PX, borderColor: segment.color }
                : { width: `${segment.widthPercent}%`, backgroundColor: segment.color }
            }
          />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function ActorBarRows({ rows }: { rows: readonly CrawlerRow[] }) {
  const scale = actorScaleOf(rows);
  return (
    <ul className="space-y-2.5">
      {rows.map((row) => (
        <li
          key={row.kind}
          className="grid grid-cols-[minmax(0,170px)_1fr_40px] items-center gap-3 text-[13px]"
        >
          <span className="leading-tight text-foreground">{KIND_LABEL[row.kind]}</span>
          <span className="flex h-[18px] gap-0.5 overflow-hidden rounded-full bg-areia-escura">
            {segmentsOfRow(row, scale).map((segment) => (
              <SegmentBlock key={segment.key} segment={segment} />
            ))}
          </span>
          <span className="text-right font-semibold tabular-nums text-foreground">
            {maskedTotalText(
              BOT_ACTORS.map((actor) => row.byActor[actor]),
              row.total,
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
