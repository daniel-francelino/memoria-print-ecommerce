import { GlobeMetric } from "./globe-markers";

export const MapView = {
  Tiles: "tiles",
  Globe: "globe",
} as const;
export type MapView = (typeof MapView)[keyof typeof MapView];

export const isMapView = (value: string): value is MapView =>
  Object.values<string>(MapView).includes(value);

export const isGlobeMetric = (value: string): value is GlobeMetric =>
  Object.values<string>(GlobeMetric).includes(value);

export const nextMapView = (value: string, current: MapView): MapView =>
  isMapView(value) ? value : current;

export const nextMetric = (value: string, current: GlobeMetric): GlobeMetric =>
  isGlobeMetric(value) ? value : current;

export const effectiveMetricOf = (chosen: GlobeMetric, paidEnabled: boolean): GlobeMetric =>
  paidEnabled ? chosen : GlobeMetric.Visits;

export const effectiveViewOf = (chosen: MapView, globeUnavailable: boolean): MapView =>
  globeUnavailable ? MapView.Tiles : chosen;
