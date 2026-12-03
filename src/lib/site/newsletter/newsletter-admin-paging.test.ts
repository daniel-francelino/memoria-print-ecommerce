import { describe, expect, it, vi } from "vitest";
import { collectExportPages } from "./newsletter-admin-paging";

const source = (size: number, cap: number) => {
  const all = Array.from({ length: size }, (_, index) => index);
  return vi.fn(async (limit: number, offset: number) => ({
    rows: all.slice(offset, offset + Math.min(limit, cap)),
    total: size,
  }));
};

describe("collectExportPages", () => {
  it("returns every row beyond one page", async () => {
    const fetchPage = source(2500, 1000);
    const rows = await collectExportPages(fetchPage);
    expect(rows).toHaveLength(2500);
    expect(rows?.[2499]).toBe(2499);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("still returns every row when the API caps a page below the requested size", async () => {
    const rows = await collectExportPages(source(1234, 500));
    expect(rows).toHaveLength(1234);
  });

  it("returns an empty list for an empty table and stops on an empty page", async () => {
    const fetchPage = source(0, 1000);
    expect(await collectExportPages(fetchPage)).toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("fails as a whole when a page fails", async () => {
    let calls = 0;
    const rows = await collectExportPages(async () =>
      ++calls === 1 ? { rows: [1], total: 5 } : null,
    );
    expect(rows).toBeNull();
  });
});
