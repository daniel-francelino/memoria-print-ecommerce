import {
  BlockSkeleton,
  CardSkeleton,
  StatusSkeleton,
  TableSkeleton,
} from "@/components/shared/admin/skeletons";
import { Skeleton } from "@/components/shared/ui/skeleton";
import {
  CITY_LOADING_LABEL,
  COUNTRIES_LOADING_LABEL,
} from "@/lib/analytics/overview/countries-texts";
import { TILE_COLUMNS, TILE_LAYOUT, TILE_ROWS } from "@/lib/analytics/overview/tile-map-layout";

const TILE_MIN_WIDTH_REM = 2.25;
const TILE_ROW_HEIGHT = "2.25rem";
const LEGEND_SWATCHES = 4;
const TABLE_ROWS = 6;
const TABLE_COLUMNS = 6;
const RANKED_ROWS = 5;
const INTEREST_ROWS = 4;
const SERIES_ROWS = 6;
const SERIES_COLUMNS = 5;
const CITY_ROWS = 5;
const LAYOUT_CELLS = Object.values(TILE_LAYOUT);

function BarRow() {
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 py-1">
      <BlockSkeleton className="h-4 w-full" />
      <BlockSkeleton className="h-3 w-full" />
      <BlockSkeleton className="h-4 w-10" />
    </div>
  );
}

function BarRows({ rows }: { rows: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <BarRow key={index} />
      ))}
    </div>
  );
}

function CollapsibleStub() {
  return <BlockSkeleton className="h-11 w-full" />;
}

export function TileMapBodySkeleton() {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-md">
        <div
          className="grid gap-1"
          style={{
            minWidth: `${TILE_COLUMNS * TILE_MIN_WIDTH_REM}rem`,
            gridTemplateColumns: `repeat(${TILE_COLUMNS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${TILE_ROWS}, ${TILE_ROW_HEIGHT})`,
          }}
        >
          {LAYOUT_CELLS.map((cell, index) => (
            <Skeleton
              key={index}
              className="rounded-md motion-reduce:animate-none"
              style={{ gridColumn: cell[0] + 1, gridRow: cell[1] + 1 }}
            />
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <BlockSkeleton className="h-4 w-10" />
        {Array.from({ length: LEGEND_SWATCHES }, (_, index) => (
          <BlockSkeleton key={index} className="size-4 rounded-sm" />
        ))}
        <BlockSkeleton className="h-4 w-10" />
      </div>
    </div>
  );
}

export function MapCardSkeleton() {
  return (
    <CardSkeleton>
      <div className="flex flex-wrap items-center gap-2">
        <BlockSkeleton className="h-11 w-36" />
        <BlockSkeleton className="h-11 w-36" />
      </div>
      <BlockSkeleton className="h-5 w-3/4" />
      <TileMapBodySkeleton />
      <BlockSkeleton className="h-5 w-2/3" />
    </CardSkeleton>
  );
}

function RankedCardSkeleton() {
  return (
    <CardSkeleton className="min-w-0">
      <BlockSkeleton className="h-4 w-3/4" />
      <BarRows rows={RANKED_ROWS} />
      <CollapsibleStub />
    </CardSkeleton>
  );
}

function SeriesCardSkeleton() {
  return (
    <CardSkeleton>
      <div className="space-y-1.5 sm:max-w-xs">
        <BlockSkeleton className="h-4 w-24" />
        <BlockSkeleton className="h-9 w-full rounded-md" />
      </div>
      <TableSkeleton rows={SERIES_ROWS} columns={SERIES_COLUMNS} />
    </CardSkeleton>
  );
}

export function InterestBodySkeleton() {
  return (
    <StatusSkeleton label={COUNTRIES_LOADING_LABEL} className="space-y-2">
      <BarRows rows={INTEREST_ROWS} />
      <BlockSkeleton className="h-4 w-1/2" />
      <CollapsibleStub />
    </StatusSkeleton>
  );
}

export function CityBodySkeleton() {
  return (
    <StatusSkeleton label={CITY_LOADING_LABEL} className="space-y-3">
      <BlockSkeleton className="h-4 w-3/4" />
      <BlockSkeleton className="h-4 w-2/3" />
      <BarRows rows={CITY_ROWS} />
      <CollapsibleStub />
    </StatusSkeleton>
  );
}

export function CountriesSkeleton() {
  return (
    <StatusSkeleton label={COUNTRIES_LOADING_LABEL}>
      <MapCardSkeleton />
      <CardSkeleton>
        <TableSkeleton rows={TABLE_ROWS} columns={TABLE_COLUMNS} />
      </CardSkeleton>
      <div className="grid gap-4 lg:grid-cols-2">
        <RankedCardSkeleton />
        <RankedCardSkeleton />
      </div>
      <CardSkeleton>
        <BlockSkeleton className="h-4 w-3/4" />
        <BarRows rows={INTEREST_ROWS} />
        <CollapsibleStub />
      </CardSkeleton>
      <SeriesCardSkeleton />
    </StatusSkeleton>
  );
}
