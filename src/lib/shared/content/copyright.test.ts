import { describe, expect, it } from "vitest";
import { copyrightLine } from "./copyright";
import type { Translatable } from "./types";

const custom = { pt: "Linha pt", en: "Line en", es: "" } as Translatable;

describe("copyrightLine", () => {
  it("prefers the CMS text for the language", () => {
    expect(copyrightLine(custom, "en", 2026)).toBe("Line en");
  });

  it("falls back to the pt CMS text when the language is empty", () => {
    expect(copyrightLine(custom, "es", 2026)).toBe("Linha pt");
  });

  it("falls back to the brand line with the year", () => {
    expect(copyrightLine(undefined, "pt", 2026)).toBe("© 2026 Memoria Print");
  });

  it("follows the year", () => {
    expect(copyrightLine(undefined, "en", 2027)).toBe("© 2027 Memoria Print");
  });
});
