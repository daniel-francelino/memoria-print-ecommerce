import { getCountries } from "libphonenumber-js/min";
import { describe, expect, it } from "vitest";
import {
  CENTROID_LAT_INDEX,
  CENTROID_LNG_INDEX,
  COUNTRY_CENTROIDS,
  centroidOf,
} from "@/lib/analytics/overview/country-centroids";

const HEMISPHERE = {
  North: 1,
  South: -1,
  East: 1,
  West: -1,
} as const;
const KNOWN_HEMISPHERES: Record<string, readonly [number, number]> = {
  BR: [HEMISPHERE.South, HEMISPHERE.West],
  PT: [HEMISPHERE.North, HEMISPHERE.West],
  JP: [HEMISPHERE.North, HEMISPHERE.East],
  AU: [HEMISPHERE.South, HEMISPHERE.East],
  US: [HEMISPHERE.North, HEMISPHERE.West],
};
const MAX_LAT = 90;
const MAX_LNG = 180;

describe("country centroids", () => {
  it("covers every country code from libphonenumber-js", () => {
    const missing = getCountries().filter((code) => centroidOf(code) === undefined);
    expect(missing).toEqual([]);
  });

  it("keeps coordinates inside valid ranges", () => {
    for (const [code, centroid] of Object.entries(COUNTRY_CENTROIDS)) {
      expect(Math.abs(centroid[CENTROID_LAT_INDEX]), code).toBeLessThanOrEqual(MAX_LAT);
      expect(Math.abs(centroid[CENTROID_LNG_INDEX]), code).toBeLessThanOrEqual(MAX_LNG);
    }
  });

  it("uses two-letter upper-case keys only", () => {
    for (const code of Object.keys(COUNTRY_CENTROIDS)) expect(code).toMatch(/^[A-Z]{2}$/);
  });

  it("returns undefined for unknown codes and object prototype keys", () => {
    expect(centroidOf("XX")).toBeUndefined();
    expect(centroidOf("ZZ")).toBeUndefined();
    expect(centroidOf("constructor")).toBeUndefined();
  });

  it("places known countries in the right hemispheres", () => {
    for (const [code, [latSign, lngSign]] of Object.entries(KNOWN_HEMISPHERES)) {
      const centroid = centroidOf(code);
      expect(Math.sign(centroid?.[CENTROID_LAT_INDEX] ?? 0), code).toBe(latSign);
      expect(Math.sign(centroid?.[CENTROID_LNG_INDEX] ?? 0), code).toBe(lngSign);
    }
  });
});
