import { describe, expect, it } from "vitest";
import { RenderActor, RenderKind } from "@/lib/shared/analytics/render-constants";
import type { CrawlerRow } from "@/lib/analytics/overview/derive";
import { actorScaleOf, segmentsOfRow } from "./actor-bars-logic";

const row = (search: number, ai: number): CrawlerRow => ({
  kind: RenderKind.Product,
  byActor: {
    [RenderActor.LikelyHuman]: 0,
    [RenderActor.SearchBot]: search,
    [RenderActor.AiCrawler]: ai,
    [RenderActor.AiUserFetch]: 0,
    [RenderActor.AutomatedUnknown]: 0,
  },
  total: search + ai,
});

describe("segmentsOfRow", () => {
  it("never sizes or labels a segment from a masked value", () => {
    const rows = [row(3, 40), row(30, 20)];
    const scale = actorScaleOf(rows);
    expect(scale).toBe(50);
    const [small, big] = segmentsOfRow(rows[0] as CrawlerRow, scale);
    expect(small?.masked).toBe(true);
    expect(small?.widthPercent).toBe(0);
    expect(big?.widthPercent).toBe(80);
  });

  it("hides every share in a row that has a masked cell", () => {
    const segments = segmentsOfRow(row(3, 40), 50);
    expect(segments.every((segment) => segment.share === null)).toBe(true);
  });

  it("shows shares with a decimal comma when all cells are large", () => {
    const segments = segmentsOfRow(row(30, 20), 50);
    expect(segments.map((segment) => segment.share)).toEqual(["60,0%", "40,0%"]);
  });
});
