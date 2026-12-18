import { describe, expect, it } from "vitest";
import { reviewTokenFromHash } from "@/lib/site/shop/review-hash-token";

const TOKEN = "ab".repeat(32);

describe("reviewTokenFromHash", () => {
  it("reads the token from the fragment", () => {
    expect(reviewTokenFromHash(`#token=${TOKEN}`)).toBe(TOKEN);
    expect(reviewTokenFromHash(`token=${TOKEN}`)).toBe(TOKEN);
  });

  it("returns null for empty, malformed or wrong-length values", () => {
    expect(reviewTokenFromHash("")).toBeNull();
    expect(reviewTokenFromHash("#token=abc")).toBeNull();
    expect(reviewTokenFromHash(`#other=${TOKEN}`)).toBeNull();
  });
});
