import { describe, expect, it } from "vitest";
import { LegalPage, PRIVACY_PATH, TERMS_PATH, legalPath, legalSlug } from "./legal-paths";

describe("legal paths", () => {
  it("maps each page to its constant", () => {
    expect(legalPath(LegalPage.Privacy)).toBe(PRIVACY_PATH);
    expect(legalPath(LegalPage.Terms)).toBe(TERMS_PATH);
  });

  it("exposes slugs without a leading slash", () => {
    expect(legalSlug(LegalPage.Privacy)).toBe("privacidade");
    expect(`/${legalSlug(LegalPage.Terms)}`).toBe(TERMS_PATH);
  });

  it("keeps root-relative single-segment paths", () => {
    for (const path of [PRIVACY_PATH, TERMS_PATH]) {
      expect(path).toMatch(/^\/[a-z-]+$/);
    }
    expect(PRIVACY_PATH).not.toBe(TERMS_PATH);
  });
});
