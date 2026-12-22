import { useMemo } from "react";
import { Globe } from "lucide-react";
import { CountryFlag } from "@/components/shared/admin/country-flag";
import { MapDots } from "./overview-parts";
import { ReportEmpty } from "./report-empty";
import {
  MAP_EMPTY_ART_BODY,
  MAP_EMPTY_ART_TITLE,
  MAP_VERIFY_BUTTON,
  MAP_EMPTY_PAID_BODY,
  MAP_EMPTY_PAID_TITLE,
  MAP_EMPTY_VISITS_BODY,
  MAP_EMPTY_VISITS_TITLE,
  MAP_LEGEND_HIGH,
  MAP_LEGEND_LOW,
  MAP_TILES_LABEL,
  MAP_UNPLACED_TITLE,
  mapTileLabelOf,
  mapTilesSummaryOf,
} from "@/lib/analytics/overview/countries-texts";
import { countryLabelOf } from "@/lib/analytics/overview/country-derive";
import {
  GlobeMetric,
  type GlobePaidRow,
  type GlobeVisitRow,
} from "@/lib/analytics/overview/globe-markers";
import { tileMapOf, type Tile, type TileLevel } from "@/lib/analytics/overview/tile-map";
import { TILE_COLUMNS, TILE_LAYOUT, TILE_ROWS } from "@/lib/analytics/overview/tile-map-layout";
import { cn } from "@/lib/shared/utils";

const LEVEL_CLASS: Record<TileLevel, string> = {
  1: "bg-areia-escura text-tinta",
  2: "bg-[color-mix(in_srgb,var(--terracota)_45%,var(--areia-clara))] text-tinta",
  3: "bg-terracota text-areia-clara",
  4: "bg-terracota-escura text-areia-clara",
};

const LEVELS: readonly TileLevel[] = [1, 2, 3, 4];
const TILE_MIN_WIDTH_REM = 2.25;
const TILE_BASE =
  "flex size-full flex-col items-center justify-center rounded-md border border-tinta-suave/40 text-[0.65rem] leading-tight font-semibold";
const TILE_FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const LAYOUT_CODES = Object.keys(TILE_LAYOUT);

function TileFace({ tile }: { tile: Tile }) {
  return (
    <>
      <span aria-hidden="true" className="flex h-3.5 items-center">
        <CountryFlag code={tile.code} />
      </span>
      <span aria-hidden="true" className="font-mono tabular-nums">
        {tile.value}
      </span>
    </>
  );
}

export function MapEmpty({
  metric,
  noGeo,
  onVerify,
}: {
  metric: GlobeMetric;
  noGeo: boolean;
  onVerify?: (() => void) | undefined;
}) {
  if (metric === GlobeMetric.Paid) {
    return (
      <ReportEmpty
        variant="compact"
        icon={Globe}
        title={MAP_EMPTY_PAID_TITLE}
        description={MAP_EMPTY_PAID_BODY}
      />
    );
  }
  if (!noGeo) {
    return (
      <ReportEmpty
        variant="compact"
        icon={Globe}
        title={MAP_EMPTY_VISITS_TITLE}
        description={MAP_EMPTY_VISITS_BODY}
      />
    );
  }
  return (
    <div className="flex flex-col items-center rounded-[14px] border border-dashed border-border bg-areia-clara px-6 py-8 text-center">
      <MapDots />
      <span
        aria-hidden="true"
        className="-mt-6 mb-3 inline-flex size-[52px] items-center justify-center rounded-full border border-border bg-card text-primary"
      >
        <Globe className="size-6" />
      </span>
      <p className="font-display text-xl font-medium text-foreground">{MAP_EMPTY_ART_TITLE}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{MAP_EMPTY_ART_BODY}</p>
      {onVerify ? (
        <button
          type="button"
          onClick={onVerify}
          className="mt-4 inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-areia-escura focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {MAP_VERIFY_BUTTON}
        </button>
      ) : null}
    </div>
  );
}

export function CountryTileMap({
  visitRows,
  paidRows,
  metric,
  onSelect,
  onVerify,
}: {
  visitRows: readonly GlobeVisitRow[];
  paidRows: readonly GlobePaidRow[];
  metric: GlobeMetric;
  onSelect?: ((code: string) => void) | undefined;
  onVerify?: (() => void) | undefined;
}) {
  const map = useMemo(() => tileMapOf(visitRows, paidRows, metric), [visitRows, paidRows, metric]);
  if (map.tiles.length === 0 && map.unplaced.length === 0) {
    return <MapEmpty metric={metric} noGeo={visitRows.length > 0} onVerify={onVerify} />;
  }
  const top = map.tiles[0] ?? map.unplaced[0];
  return (
    <div className="space-y-3">
      <p className="sr-only">
        {mapTilesSummaryOf(
          map.tiles.length + map.unplaced.length,
          top ? countryLabelOf(top.code) : null,
          top?.value ?? 0,
        )}
      </p>
      <div
        className="overflow-x-auto rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        role="region"
        aria-label={MAP_TILES_LABEL}
        tabIndex={0}
      >
        <div
          className="relative grid gap-1"
          style={{
            minWidth: `${TILE_COLUMNS * TILE_MIN_WIDTH_REM}rem`,
            gridTemplateColumns: `repeat(${TILE_COLUMNS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${TILE_ROWS}, 2.25rem)`,
          }}
        >
          {LAYOUT_CODES.map((code) => {
            const cell = TILE_LAYOUT[code];
            if (!cell) return null;
            return (
              <div
                key={code}
                aria-hidden="true"
                className="rounded-md bg-areia-escura/30"
                style={{ gridColumn: cell[0] + 1, gridRow: cell[1] + 1 }}
              />
            );
          })}
          {map.tiles.map((tile) => {
            const name = countryLabelOf(tile.code);
            const label = mapTileLabelOf(name, tile.value);
            const placement = { gridColumn: tile.column + 1, gridRow: tile.row + 1 };
            return onSelect ? (
              <button
                key={tile.code}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => onSelect(tile.code)}
                className={cn(TILE_BASE, TILE_FOCUS, LEVEL_CLASS[tile.level], "z-10")}
                style={placement}
              >
                <TileFace tile={tile} />
              </button>
            ) : (
              <div
                key={tile.code}
                role="img"
                tabIndex={0}
                aria-label={label}
                title={label}
                className={cn(TILE_BASE, TILE_FOCUS, LEVEL_CLASS[tile.level], "z-10")}
                style={placement}
              >
                <TileFace tile={tile} />
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{MAP_LEGEND_LOW}</span>
        <span aria-hidden="true" className="flex gap-1">
          {LEVELS.map((level) => (
            <span
              key={level}
              className={cn("size-4 rounded-sm border border-tinta-suave/40", LEVEL_CLASS[level])}
            />
          ))}
        </span>
        <span>{MAP_LEGEND_HIGH}</span>
      </div>
      {map.unplaced.length > 0 ? (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{MAP_UNPLACED_TITLE}:</span>{" "}
          {map.unplaced.map((entry) => `${countryLabelOf(entry.code)}, ${entry.value}`).join("; ")}.
        </p>
      ) : null}
    </div>
  );
}
