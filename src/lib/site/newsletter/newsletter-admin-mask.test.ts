import { describe, expect, it } from "vitest";
import { maskNewsletterEmail } from "./newsletter-admin-mask";

describe("maskNewsletterEmail", () => {
  it("keeps only the first letters and the domain extension", () => {
    expect(maskNewsletterEmail("ana.silva@example.com")).toBe("a***@e***.com");
  });

  it("never leaks a malformed address", () => {
    expect(maskNewsletterEmail("nope")).toBe("***");
    expect(maskNewsletterEmail("@x.com")).toBe("***");
  });
});
