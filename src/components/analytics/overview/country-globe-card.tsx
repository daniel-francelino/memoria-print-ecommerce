import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Globe, LayoutGrid, Map as MapIcon, MapPinOff } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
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
import { CardHeading, SegmentedControl } from "./overview-parts";
import { ReportEmpty } from "./report-empty";

const GlobeCanvas = lazy(() => import("./globe-canvas"));

const METRIC_OPTIONS = [
  { value: GlobeMetric.Visits, label: GLOBE_METRIC_VISITS },
  { value: GlobeMetric.Paid, label: GLOBE_METRIC_PAID },
] as const;

const VIEW_OPTIONS = [
  { value: MapView.Tiles, label: MAP_VIEW_TILES, icon: LayoutGrid },
  { value: MapView.Globe, label: MAP_VIEW_GLOBE, icon: Globe },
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
  onVerify,
}: {
  visitRows: readonly GlobeVisitRow[];
  paidRows: readonly GlobePaidRow[];
  paidNote?: string;
  paidStatus?: ReactNode;
  paidEnabled?: boolean;
  defaultMetric?: GlobeMetric;
  defaultView?: MapView;
  onSelectCountry?: (code: string) => void;
  onVerify?: () => void;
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
    <SegmentedControl
      tabs
      label={GLOBE_METRIC_LABEL}
      options={METRIC_OPTIONS.filter((option) => paidEnabled || option.value !== GlobeMetric.Paid)}
      value={metric}
      onChange={(value) => setMetric(nextMetric(value, chosen))}
    />
  );

  const viewToggle = (
    <SegmentedControl
      label={MAP_VIEW_LABEL}
      options={VIEW_OPTIONS}
      value={view}
      onChange={(value) => setView(nextMapView(value, chosenView))}
    />
  );

  const globeBody = () => {
    if (markers.length === 0) {
      return <MapEmpty metric={metric} noGeo={visitRows.length > 0} onVerify={onVerify} />;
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
        onVerify={onVerify}
      />
    );
  };

  return (
    <SectionCard padding="lg" className="min-w-0 flex-[1_1_520px]">
      <div className="flex items-start justify-between gap-3">
        <CardHeading icon={MapIcon} title={MAP_TITLE} description={SUBTITLE[metric]} />
        <div className="shrink-0">{metricToggle}</div>
      </div>
      <div className="mt-3">{viewToggle}</div>
      {unavailable ? (
        <ReportEmpty
          variant="compact"
          icon={MapPinOff}
          title={GLOBE_UNAVAILABLE_TITLE}
          description={GLOBE_UNAVAILABLE_TEXT}
        />
      ) : null}
      <div className="mt-4">{body()}</div>
      <div className="mt-3 space-y-1 text-sm text-muted-foreground">
        {metric === GlobeMetric.Paid && paidNote ? <p>{paidNote}</p> : null}
        {view === MapView.Globe && markers.length > 0 && !paidBlocked ? (
          <p>
            {globeSummaryOf(markers.length)} {GLOBE_LEGEND}
          </p>
        ) : null}
        {markers.length > 0 &&
        view === MapView.Tiles &&
        onSelectCountry &&
        metric === GlobeMetric.Visits ? (
          <p>{MAP_SELECT_HINT}</p>
        ) : null}
      </div>
    </SectionCard>
  );
}
