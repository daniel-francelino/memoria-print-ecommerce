import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Globe, MapPinOff } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/shared/ui/toggle-group";
import {
  GlobeMetric,
  globeMarkersOf,
  type GlobePaidRow,
  type GlobeVisitRow,
} from "@/lib/analytics/overview/globe-markers";
import {
  GLOBE_EMPTY_PAID,
  GLOBE_EMPTY_TITLE,
  GLOBE_EMPTY_VISITS,
  GLOBE_LEGEND,
  GLOBE_LOADING_LABEL,
  GLOBE_MASK_NOTE,
  GLOBE_METRIC_LABEL,
  GLOBE_METRIC_PAID,
  GLOBE_METRIC_VISITS,
  GLOBE_TABLE_HINT,
  GLOBE_TITLE,
  GLOBE_UNAVAILABLE_TEXT,
  GLOBE_UNAVAILABLE_TITLE,
  globeSummaryOf,
} from "@/lib/analytics/overview/globe-texts";

const GlobeCanvas = lazy(() => import("./globe-canvas"));

const METRIC_OPTIONS = [
  { value: GlobeMetric.Visits, label: GLOBE_METRIC_VISITS },
  { value: GlobeMetric.Paid, label: GLOBE_METRIC_PAID },
] as const;

const EMPTY_TEXT: Record<GlobeMetric, string> = {
  [GlobeMetric.Visits]: GLOBE_EMPTY_VISITS,
  [GlobeMetric.Paid]: GLOBE_EMPTY_PAID,
};

const isGlobeMetric = (value: string): value is GlobeMetric =>
  Object.values<string>(GlobeMetric).includes(value);

function GlobeSkeleton() {
  return (
    <div role="status" aria-label={GLOBE_LOADING_LABEL} className="mx-auto w-full max-w-md">
      <Skeleton className="aspect-square w-full rounded-full" />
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
}: {
  visitRows: readonly GlobeVisitRow[];
  paidRows: readonly GlobePaidRow[];
  paidNote?: string;
  paidStatus?: ReactNode;
  paidEnabled?: boolean;
  defaultMetric?: GlobeMetric;
}) {
  const [chosen, setMetric] = useState<GlobeMetric>(defaultMetric);
  const metric = paidEnabled ? chosen : GlobeMetric.Visits;
  const paidBlocked = metric === GlobeMetric.Paid && paidStatus != null;
  const [mounted, setMounted] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const markers = useMemo(
    () => globeMarkersOf(visitRows, paidRows, metric),
    [visitRows, paidRows, metric],
  );
  const markUnavailable = useCallback(() => setUnavailable(true), []);

  useEffect(() => {
    setMounted(true);
  }, []);

  const changeMetric = (value: string) => {
    if (isGlobeMetric(value)) setMetric(value);
  };

  const toggle = (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={metric}
      onValueChange={changeMetric}
      aria-label={GLOBE_METRIC_LABEL}
    >
      {METRIC_OPTIONS.filter((option) => paidEnabled || option.value !== GlobeMetric.Paid).map(
        (option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="px-3">
            {option.label}
          </ToggleGroupItem>
        ),
      )}
    </ToggleGroup>
  );

  const body = () => {
    if (paidBlocked) return paidStatus;
    if (unavailable) {
      return (
        <EmptyState
          icon={MapPinOff}
          title={GLOBE_UNAVAILABLE_TITLE}
          description={GLOBE_UNAVAILABLE_TEXT}
        />
      );
    }
    if (markers.length === 0) {
      return <EmptyState icon={Globe} title={GLOBE_EMPTY_TITLE} description={EMPTY_TEXT[metric]} />;
    }
    if (!mounted) return <GlobeSkeleton />;
    return (
      <Suspense fallback={<GlobeSkeleton />}>
        <GlobeCanvas markers={markers} onUnavailable={markUnavailable} />
      </Suspense>
    );
  };

  return (
    <SectionCard title={GLOBE_TITLE} icon={Globe} actions={toggle}>
      {body()}
      <div className="space-y-1 text-sm text-muted-foreground">
        {metric === GlobeMetric.Paid && paidNote ? <p>{paidNote}</p> : null}
        {markers.length > 0 && !unavailable && !paidBlocked ? (
          <p>
            {globeSummaryOf(markers.length)} {GLOBE_LEGEND}
          </p>
        ) : null}
        <p>
          {GLOBE_MASK_NOTE} {GLOBE_TABLE_HINT}
        </p>
      </div>
    </SectionCard>
  );
}
