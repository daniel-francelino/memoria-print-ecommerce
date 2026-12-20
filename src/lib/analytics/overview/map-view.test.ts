import { describe, expect, it } from "vitest";
import { GlobeMetric } from "@/lib/analytics/overview/globe-markers";
import {
  MapView,
  effectiveMetricOf,
  effectiveViewOf,
  isMapView,
  nextMapView,
  nextMetric,
} from "@/lib/analytics/overview/map-view";

describe("map view state", () => {
  it("recognises only known views", () => {
    expect(isMapView("tiles")).toBe(true);
    expect(isMapView("globe")).toBe(true);
    expect(isMapView("")).toBe(false);
  });

  it("keeps the current view when the toggle is deselected", () => {
    expect(nextMapView("", MapView.Globe)).toBe(MapView.Globe);
    expect(nextMapView("globe", MapView.Tiles)).toBe(MapView.Globe);
  });

  it("keeps the current metric when the toggle is deselected", () => {
    expect(nextMetric("", GlobeMetric.Paid)).toBe(GlobeMetric.Paid);
    expect(nextMetric("paid", GlobeMetric.Visits)).toBe(GlobeMetric.Paid);
  });

  it("forces visits without permission for purchases", () => {
    expect(effectiveMetricOf(GlobeMetric.Paid, false)).toBe(GlobeMetric.Visits);
    expect(effectiveMetricOf(GlobeMetric.Paid, true)).toBe(GlobeMetric.Paid);
  });

  it("falls back to tiles when the globe cannot draw", () => {
    expect(effectiveViewOf(MapView.Globe, true)).toBe(MapView.Tiles);
    expect(effectiveViewOf(MapView.Globe, false)).toBe(MapView.Globe);
  });
});
