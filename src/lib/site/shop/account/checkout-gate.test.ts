import { describe, expect, it } from "vitest";
import { LegalPage, localizedLegalPath } from "@/lib/shared/legal-paths";
import { checkoutPath } from "@/lib/shared/content/store-paths";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import { checkoutSignInHref, safeReturnTo } from "@/lib/site/shop/account/account-paths";
import { decideCheckoutGate } from "@/lib/site/shop/checkout-gate";
import { shopTexts } from "@/lib/site/shop/shop-texts";

describe("checkout gate", () => {
  it("allows signed-in and blocks guests", () => {
    expect(decideCheckoutGate({ signedIn: true })).toEqual({ allow: true });
    expect(decideCheckoutGate({ signedIn: false })).toEqual({
      allow: false,
      reason: "account_required",
    });
  });

  it.each(SUPPORTED_LANGUAGES)(
    "sign-in href keeps language and a safe returnTo (%s)",
    (language) => {
      const href = checkoutSignInHref(language);
      expect(href.startsWith(`/${language}/`)).toBe(true);
      const returnTo = new URL(href, "https://x.invalid").searchParams.get("returnTo");
      expect(returnTo).toBe(checkoutPath(language));
      expect(safeReturnTo(returnTo)).toBe(returnTo);
    },
  );

  it.each(SUPPORTED_LANGUAGES)("legal hrefs are prefixed with the language (%s)", (language) => {
    expect(localizedLegalPath(language, LegalPage.Terms)).toBe(`/${language}/termos`);
    expect(localizedLegalPath(language, LegalPage.Privacy)).toBe(`/${language}/privacidade`);
  });

  it.each(SUPPORTED_LANGUAGES)("has gate texts in %s", (language) => {
    const texts = shopTexts[language];
    expect(texts.checkoutGate.heading).not.toBe("");
    expect(texts.checkoutGate.mergedNotice(2)).toContain("2");
    expect(texts.checkoutGate.droppedNotice(1)).not.toBe("");
    expect(texts.errors.accountRequired).not.toBe("");
    expect(texts.checkout.emailFromAccount).not.toBe("");
  });
});
