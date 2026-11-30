import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/shared/email/templates";
import { EmailLocale, EmailTemplate } from "@/lib/shared/email/types";

describe("shipping notice", () => {
  const trackingUrl = "https://track.example/AB123?a=1&b=2";

  it("renders plain text with the order number and the tracking url verbatim", () => {
    for (const locale of Object.values(EmailLocale)) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.ShippingNotice,
        orderNumber: "MP-1<b>",
        trackingUrl,
      });
      expect(mail.subject).toContain("MP-1<b>");
      expect(mail.text).toContain(trackingUrl);
      expect(Object.keys(mail).sort()).toEqual(["subject", "text"]);
    }
  });

  it("omits the link when there is no tracking url", () => {
    const mail = renderEmail(EmailLocale.En, {
      template: EmailTemplate.ShippingNotice,
      orderNumber: "MP-2",
      trackingUrl: null,
    });
    expect(mail.text).not.toContain("http");
  });
});
