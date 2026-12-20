import { describe, expect, it } from "vitest";
import { X_DEFAULT, withXDefault } from "@/lib/shared/hreflang";

const link = (hreflang: string) => ({ hreflang, href: `https://x.test/${hreflang}` });

describe("withXDefault", () => {
  it("points x-default to the en alternate when emitted", () => {
    const result = withXDefault([link("pt"), link("en"), link("es")]);
    expect(result).toEqual([
      link("pt"),
      link("en"),
      link("es"),
      { hreflang: X_DEFAULT, href: "https://x.test/en" },
    ]);
  });

  it("falls back to the first emitted alternate without en", () => {
    expect(withXDefault([link("pt"), link("es")]).at(-1)).toEqual({
      hreflang: X_DEFAULT,
      href: "https://x.test/pt",
    });
  });

  it("keeps a single pt alternate and never adds x-default to an empty set", () => {
    expect(withXDefault([link("pt")])).toHaveLength(2);
    expect(withXDefault([])).toEqual([]);
  });

  it("replaces an existing x-default instead of duplicating it", () => {
    const result = withXDefault([link("pt"), { hreflang: X_DEFAULT, href: "https://x.test/old" }]);
    expect(result.filter((item) => item.hreflang === X_DEFAULT)).toHaveLength(1);
    expect(result.at(-1)?.href).toBe("https://x.test/pt");
  });
});
