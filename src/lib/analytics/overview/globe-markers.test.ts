import { describe, expect, it } from "vitest";
import { SMALL_CELL_LIMIT } from "@/lib/analytics/overview/cells";
import { CountryBucket } from "@/lib/analytics/overview/country-constants";
import { centroidOf } from "@/lib/analytics/overview/country-centroids";
import {
  GlobeMetric,
  MARKER_SIZE_MAX,
  MARKER_SIZE_MIN,
  globeMarkersOf,
} from "@/lib/analytics/overview/globe-markers";

const visit = (code: string, person: number) => ({ code, person });
const paid = (countryCode: string, total: number) => ({ countryCode, paid: total });

describe("globeMarkersOf", () => {
  it("returns nothing for empty input", () => {
    expect(globeMarkersOf([], [], GlobeMetric.Visits)).toEqual([]);
    expect(globeMarkersOf([], [], GlobeMetric.Paid)).toEqual([]);
  });

  it("maps a country to its centroid", () => {
    const marker = globeMarkersOf([visit("PT", 40)], [], GlobeMetric.Visits)[0];
    expect(marker?.code).toBe("PT");
    expect(marker?.value).toBe(40);
    expect(marker?.location).toEqual(centroidOf("PT"));
  });

  it("reads only the selected metric", () => {
    const visits = [visit("PT", 40)];
    const sales = [paid("BR", 9)];
    expect(globeMarkersOf(visits, sales, GlobeMetric.Visits).map((m) => m.code)).toEqual(["PT"]);
    expect(globeMarkersOf(visits, sales, GlobeMetric.Paid).map((m) => m.code)).toEqual(["BR"]);
  });

  it("drops small cells and zero for both metrics", () => {
    const small = SMALL_CELL_LIMIT - 1;
    expect(
      globeMarkersOf(
        [visit("PT", small), visit("BR", 0), visit("ES", SMALL_CELL_LIMIT)],
        [],
        GlobeMetric.Visits,
      ).map((m) => m.code),
    ).toEqual(["ES"]);
    expect(
      globeMarkersOf(
        [],
        [paid("PT", small), paid("BR", 0), paid("ES", SMALL_CELL_LIMIT)],
        GlobeMetric.Paid,
      ).map((m) => m.code),
    ).toEqual(["ES"]);
  });

  it("drops country buckets", () => {
    const rows = Object.values(CountryBucket).map((code) => visit(code, 100));
    expect(
      globeMarkersOf([...rows, visit("PT", 100)], [], GlobeMetric.Visits).map((m) => m.code),
    ).toEqual(["PT"]);
  });

  it("drops codes without a centroid", () => {
    expect(
      globeMarkersOf([visit("QQ", 100), visit("PT", 100)], [], GlobeMetric.Visits).map(
        (m) => m.code,
      ),
    ).toEqual(["PT"]);
  });

  it("sizes proportionally to the maximum within the clamp", () => {
    const markers = globeMarkersOf(
      [visit("PT", 1000), visit("BR", 500), visit("ES", SMALL_CELL_LIMIT)],
      [],
      GlobeMetric.Visits,
    );
    const bySize = Object.fromEntries(markers.map((m) => [m.code, m.size]));
    expect(bySize["PT"]).toBe(MARKER_SIZE_MAX);
    expect(bySize["BR"]).toBeCloseTo(MARKER_SIZE_MAX / 2);
    expect(bySize["ES"]).toBe(MARKER_SIZE_MIN);
    for (const marker of markers) {
      expect(marker.size).toBeGreaterThanOrEqual(MARKER_SIZE_MIN);
      expect(marker.size).toBeLessThanOrEqual(MARKER_SIZE_MAX);
    }
  });

  it("gives a single country the maximum size", () => {
    const marker = globeMarkersOf([], [paid("PT", 7)], GlobeMetric.Paid)[0];
    expect(marker?.size).toBe(MARKER_SIZE_MAX);
  });

  it("orders by value descending then code", () => {
    const markers = globeMarkersOf(
      [visit("BR", 10), visit("PT", 20), visit("AR", 10)],
      [],
      GlobeMetric.Visits,
    );
    expect(markers.map((m) => m.code)).toEqual(["PT", "AR", "BR"]);
  });

  it("sums repeated codes before masking", () => {
    const markers = globeMarkersOf([visit("PT", 3), visit("PT", 3)], [], GlobeMetric.Visits);
    expect(markers).toHaveLength(1);
    expect(markers[0]?.value).toBe(6);
  });

  it("masks a sum that stays below the threshold and keeps one that reaches it", () => {
    const below = globeMarkersOf(
      [visit("PT", 2), visit("PT", SMALL_CELL_LIMIT - 3)],
      [],
      GlobeMetric.Visits,
    );
    expect(below).toEqual([]);
    const reached = globeMarkersOf(
      [visit("PT", 2), visit("PT", SMALL_CELL_LIMIT - 2)],
      [],
      GlobeMetric.Visits,
    );
    expect(reached.map((m) => m.value)).toEqual([SMALL_CELL_LIMIT]);
  });

  it("clamps tiny shares to the minimum size", () => {
    const markers = globeMarkersOf(
      [visit("PT", 1_000_000), visit("BR", SMALL_CELL_LIMIT)],
      [],
      GlobeMetric.Visits,
    );
    expect(markers.find((m) => m.code === "BR")?.size).toBe(MARKER_SIZE_MIN);
  });

  it("ignores non finite and negative values", () => {
    const markers = globeMarkersOf(
      [visit("PT", Number.NaN), visit("BR", -10), visit("ES", Number.POSITIVE_INFINITY)],
      [],
      GlobeMetric.Visits,
    );
    expect(markers).toEqual([]);
  });

  it("keeps visits and paid independent for the same country", () => {
    const visits = [visit("PT", 100)];
    const sales = [paid("PT", 7)];
    expect(globeMarkersOf(visits, sales, GlobeMetric.Visits)[0]?.value).toBe(100);
    expect(globeMarkersOf(visits, sales, GlobeMetric.Paid)[0]?.value).toBe(7);
  });

  it("is deterministic regardless of input order", () => {
    const rows = [visit("BR", 10), visit("PT", 20), visit("AR", 10)];
    const forward = globeMarkersOf(rows, [], GlobeMetric.Visits);
    const backward = globeMarkersOf([...rows].reverse(), [], GlobeMetric.Visits);
    expect(backward).toEqual(forward);
  });
});
