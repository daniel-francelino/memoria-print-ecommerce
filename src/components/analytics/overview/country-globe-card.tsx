import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Globe, MapPinOff } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { ToggleGroup, ToggleGroupItem } from "@/components/shared/ui/toggle-group";
import {
  MAP_LEGEND_NOTE,
  MAP_SELECT_HINT,
  MAP_SUBTITLE_PAID,
  MAP_SUBTITLE_VISITS,
  MAP_TITLE,
  MAP_VIEW_GLOBE,
  MAP_VIEW_LABEL,
  MAP_VIEW_TILES,
} from "@/lib/analytics/overview/countries-texts";
import {
  GlobeMetric,
  globeMarkersOf,
  type GlobePaidRow,
  type GlobeVisitRow,
} from "@/lib/analytics/overview/globe-markers";
import {
  GLOBE_LEGEND,
  GLOBE_LOADING_LABEL,
  GLOBE_METRIC_LABEL,
  GLOBE_METRIC_PAID,
  GLOBE_METRIC_VISITS,
  GLOBE_UNAVAILABLE_TEXT,
  GLOBE_UNAVAILABLE_TITLE,
  globeSummaryOf,
} from "@/lib/analytics/overview/globe-texts";
import {
  MapView,
  effectiveMetricOf,
  effectiveViewOf,
  nextMapView,
  nextMetric,
} from "@/lib/analytics/overview/map-view";
import { TileMapBodySkeleton } from "./countries-skeleton";
import { CountryTileMap, MapEmpty } from "./country-tile-map";
import { ReportEmpty } from "./report-empty";

const GlobeCanvas = lazy(() => import("./globe-canvas"));

const METRIC_OPTIONS = [
  { value: GlobeMetric.Visits, label: GLOBE_METRIC_VISITS },
  { value: GlobeMetric.Paid, label: GLOBE_METRIC_PAID },
] as const;

const VIEW_OPTIONS = [
  { value: MapView.Tiles, label: MAP_VIEW_TILES },
  { value: MapView.Globe, label: MAP_VIEW_GLOBE },
] as const;

const SUBTITLE: Record<GlobeMetric, string> = {
  [GlobeMetric.Visits]: MAP_SUBTITLE_VISITS,
  [GlobeMetric.Paid]: MAP_SUBTITLE_PAID,
};

function GlobeSkeleton() {
  return (
    <div role="status" aria-label={GLOBE_LOADING_LABEL} aria-busy="true">
      <TileMapBodySkeleton />
    </div>
  );
}

export function CountryGlobeCard({
  visitRows,
  paidRows,
  paidNote,
  paidStatus,
  paidEnabled = true,
  defaultMetric = GlobeMetric.Visits,
  defaultView = MapView.Tiles,
  onSelectCountry,
}: {
  visitRows: readonly GlobeVisitRow[];
  paidRows: readonly GlobePaidRow[];
  paidNote?: string;
  paidStatus?: ReactNode;
  paidEnabled?: boolean;
  defaultMetric?: GlobeMetric;
  defaultView?: MapView;
  onSelectCountry?: (code: string) => void;
}) {
  const [chosen, setMetric] = useState<GlobeMetric>(defaultMetric);
  const [chosenView, setView] = useState<MapView>(defaultView);
  const metric = effectiveMetricOf(chosen, paidEnabled);
  const paidBlocked = metric === GlobeMetric.Paid && paidStatus != null;
  const [mounted, setMounted] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const view = effectiveViewOf(chosenView, unavailable);
  const markers = useMemo(
    () => globeMarkersOf(visitRows, paidRows, metric),
    [visitRows, paidRows, metric],
  );
  const markUnavailable = useCallback(() => setUnavailable(true), []);

  useEffect(() => {
    setMounted(true);
  }, []);

  const metricToggle = (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={metric}
      onValueChange={(value) => setMetric(nextMetric(value, chosen))}
      aria-label={GLOBE_METRIC_LABEL}
    >
      {METRIC_OPTIONS.filter((option) => paidEnabled || option.value !== GlobeMetric.Paid).map(
        (option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="min-h-11 px-3">
            {option.label}
          </ToggleGroupItem>
        ),
      )}
    </ToggleGroup>
  );

  const viewToggle = (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={view}
      onValueChange={(value) => setView(nextMapView(value, chosenView))}
      aria-label={MAP_VIEW_LABEL}
    >
      {VIEW_OPTIONS.map((option) => (
        <ToggleGroupItem key={option.value} value={option.value} className="min-h-11 px-3">
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  const globeBody = () => {
    if (markers.length === 0) {
      return <MapEmpty metric={metric} noGeo={visitRows.length > 0} />;
    }
    if (!mounted) return <GlobeSkeleton />;
    return (
      <Suspense fallback={<GlobeSkeleton />}>
        <GlobeCanvas markers={markers} onUnavailable={markUnavailable} />
      </Suspense>
    );
  };

  const body = () => {
    if (paidBlocked) return paidStatus;
    if (view === MapView.Globe) return globeBody();
    return (
      <CountryTileMap
        visitRows={visitRows}
        paidRows={paidRows}
        metric={metric}
        onSelect={metric === GlobeMetric.Visits ? onSelectCountry : undefined}
      />
    );
  };

  return (
    <SectionCard
      title={MAP_TITLE}
      icon={Globe}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {viewToggle}
          {metricToggle}
        </div>
      }
    >
      <p className="text-sm text-muted-foreground">{SUBTITLE[metric]}</p>
      {unavailable ? (
        <ReportEmpty
          variant="compact"
          icon={MapPinOff}
          title={GLOBE_UNAVAILABLE_TITLE}
          description={GLOBE_UNAVAILABLE_TEXT}
        />
      ) : null}
      {body()}
      <div className="space-y-1 text-sm text-muted-foreground">
        {metric === GlobeMetric.Paid && paidNote ? <p>{paidNote}</p> : null}
        {view === MapView.Globe && markers.length > 0 && !paidBlocked ? (
          <p>
            {globeSummaryOf(markers.length)} {GLOBE_LEGEND}
          </p>
        ) : null}
        <p>{MAP_LEGEND_NOTE}</p>
        {view === MapView.Tiles && onSelectCountry && metric === GlobeMetric.Visits ? (
          <p>{MAP_SELECT_HINT}</p>
        ) : null}
      </div>
    </SectionCard>
  );
}
