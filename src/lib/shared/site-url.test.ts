import { describe, expect, it } from "vitest";
import { SITE_URL } from "@/lib/shared/contact";
import { resolveBaseUrl } from "@/lib/shared/site-url";

const FALLBACK = "https://fallback.example";

describe("resolveBaseUrl", () => {
  it("uses the configured https origin and strips path and trailing slash", () => {
    expect(resolveBaseUrl("https://a.example/x/", true, FALLBACK)).toBe("https://a.example");
    expect(resolveBaseUrl("https://a.example///", true, FALLBACK)).toBe("https://a.example");
  });

  it("allows http only outside production", () => {
    expect(resolveBaseUrl("http://localhost:3000", false, FALLBACK)).toBe("http://localhost:3000");
    expect(resolveBaseUrl("http://localhost:3000", true, FALLBACK)).toBe(FALLBACK);
  });

  it("falls back when missing, blank or invalid", () => {
    expect(resolveBaseUrl(undefined, true, FALLBACK)).toBe(FALLBACK);
    expect(resolveBaseUrl("", true, FALLBACK)).toBe(FALLBACK);
    expect(resolveBaseUrl("not a url", false, FALLBACK)).toBe(FALLBACK);
    expect(resolveBaseUrl("javascript:alert(1)", false, FALLBACK)).toBe(FALLBACK);
    expect(resolveBaseUrl("ftp://a.example", false, FALLBACK)).toBe(FALLBACK);
  });

  it("defaults the fallback to the apex site url", () => {
    expect(SITE_URL).toBe("https://memoriaprint.pt");
    expect(resolveBaseUrl(undefined, true)).toBe(SITE_URL);
  });
});
