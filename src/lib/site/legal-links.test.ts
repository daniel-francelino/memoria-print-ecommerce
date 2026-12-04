import { describe, expect, it } from "vitest";
import { PRIVACY_PATH } from "@/lib/shared/legal-paths";
import { NEWSLETTER_POLICY_URL } from "@/lib/site/newsletter/newsletter-consent";
import { WAITLIST_POLICY_URL } from "@/lib/site/shop/waitlist-types";

describe("consent policy links", () => {
  it("derive from the single privacy path", () => {
    expect(NEWSLETTER_POLICY_URL).toBe(PRIVACY_PATH);
    expect(WAITLIST_POLICY_URL).toBe(PRIVACY_PATH);
  });
});
