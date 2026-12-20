import { describe, expect, it } from "vitest";
import { RenderSource } from "@/lib/shared/analytics/render-constants";
import type { SourceClassRow } from "@/lib/analytics/overview/derive";
import { classShareHiddenOf, classValueTextOf, directBannerOf, shareTextOf } from "./sources-logic";

const row = (source: RenderSource, total: number, all: number): SourceClassRow => ({
  source,
  total,
  shareBps: Math.round((total / all) * 10_000),
});

describe("shareTextOf", () => {
  it("hides the ratio when the count is masked", () => {
    const rows = [row(RenderSource.Direct, 234, 244), row(RenderSource.Search, 1, 244)];
    expect(shareTextOf(rows[1] as SourceClassRow, rows)).toBe("—");
  });

  it("hides every ratio while any sibling is masked", () => {
    const rows = [row(RenderSource.Direct, 234, 244), row(RenderSource.Search, 1, 244)];
    expect(shareTextOf(rows[0] as SourceClassRow, rows)).toBe("—");
    expect(classShareHiddenOf(rows)).toBe(true);
  });

  it("shows the ratio when no cell is masked", () => {
    const rows = [row(RenderSource.Direct, 30, 50), row(RenderSource.Search, 20, 50)];
    expect(shareTextOf(rows[0] as SourceClassRow, rows)).toBe("60,0%");
    expect(classShareHiddenOf(rows)).toBe(false);
  });

  it("hides when the share is unknown", () => {
    const rows: SourceClassRow[] = [{ source: RenderSource.Direct, total: 30, shareBps: null }];
    expect(shareTextOf(rows[0] as SourceClassRow, rows)).toBe("—");
  });
});

describe("directBannerOf", () => {
  it("is null without a direct row or when direct is small", () => {
    expect(directBannerOf([row(RenderSource.Search, 30, 30)])).toBeNull();
    expect(directBannerOf([row(RenderSource.Direct, 2, 2)])).toBeNull();
  });

  it("is null when direct is below half", () => {
    expect(
      directBannerOf([row(RenderSource.Direct, 10, 40), row(RenderSource.Search, 30, 40)]),
    ).toBeNull();
  });

  it("omits the total when a sibling is masked", () => {
    expect(
      directBannerOf([row(RenderSource.Direct, 234, 235), row(RenderSource.Search, 1, 235)]),
    ).toEqual({ totalText: null });
  });

  it("includes the total when nothing is masked", () => {
    const banner = directBannerOf([
      row(RenderSource.Direct, 30, 50),
      row(RenderSource.Search, 20, 50),
    ]);
    expect(banner?.totalText).toBe("50");
  });
});

describe("classValueTextOf", () => {
  it("joins count and share when every type has enough visits", () => {
    const rows = [row(RenderSource.Direct, 234, 246), row(RenderSource.Search, 12, 246)];
    expect(classValueTextOf(rows[0] as SourceClassRow, rows)).toBe("234 · 95,1%");
  });

  it("shows only counts when any type is below the limit", () => {
    const rows = [row(RenderSource.Direct, 234, 238), row(RenderSource.Search, 4, 238)];
    expect(classValueTextOf(rows[0] as SourceClassRow, rows)).toBe("234");
    expect(classValueTextOf(rows[1] as SourceClassRow, rows)).toBe("< 5");
  });
});
