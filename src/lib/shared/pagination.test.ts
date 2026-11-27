import { describe, expect, it } from "vitest";
import { PAGE_SIZE_MAX, paginationInput } from "@/lib/shared/pagination";

describe("paginationInput", () => {
  it("accepts a valid page and size", () => {
    expect(paginationInput.safeParse({ page: 1, pageSize: 10 }).success).toBe(true);
  });

  it("rejects a page below one", () => {
    expect(paginationInput.safeParse({ page: 0, pageSize: 10 }).success).toBe(false);
  });

  it("rejects a size above the maximum", () => {
    expect(paginationInput.safeParse({ page: 1, pageSize: PAGE_SIZE_MAX + 1 }).success).toBe(false);
  });
});
