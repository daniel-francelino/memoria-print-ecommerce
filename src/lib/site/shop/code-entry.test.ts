import { describe, expect, it } from "vitest";
import { CODE_LENGTH, isCompleteCode, normalizeCode } from "./code-entry";

describe("normalizeCode", () => {
  it("strips spaces, dashes and letters", () => {
    expect(normalizeCode("123 456")).toBe("123456");
    expect(normalizeCode("12-34-56")).toBe("123456");
    expect(normalizeCode("a1b2c3")).toBe("123");
  });

  it("caps the length", () => {
    expect(normalizeCode("12345678")).toHaveLength(CODE_LENGTH);
  });

  it("returns empty for no digits", () => {
    expect(normalizeCode("abc")).toBe("");
  });
});

describe("isCompleteCode", () => {
  it("accepts exactly six digits", () => {
    expect(isCompleteCode("123456")).toBe(true);
    expect(isCompleteCode(" 123456 ")).toBe(true);
  });

  it("rejects incomplete or non numeric values", () => {
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("1234567")).toBe(false);
    expect(isCompleteCode("12345a")).toBe(false);
  });
});
