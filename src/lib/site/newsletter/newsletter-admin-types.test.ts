import { describe, expect, it } from "vitest";
import { summarizeNewsletterCounts } from "./newsletter-admin-counts";
import {
  newsletterAdminExportSchema,
  newsletterAdminFiltersSchema,
} from "./newsletter-admin-types";

describe("newsletterAdminFiltersSchema", () => {
  it("applies defaults", () => {
    expect(newsletterAdminFiltersSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it("accepts valid filters", () => {
    expect(
      newsletterAdminFiltersSchema.parse({ status: "active", locale: "es", page: 2, pageSize: 50 }),
    ).toEqual({ status: "active", locale: "es", page: 2, pageSize: 50 });
  });

  it.each([
    { status: "bogus" },
    { locale: "fr" },
    { page: 0 },
    { pageSize: 51 },
    { email: "a@b.com" },
  ])("rejects %j", (input) => {
    expect(newsletterAdminFiltersSchema.safeParse(input).success).toBe(false);
  });
});

describe("newsletterAdminExportSchema", () => {
  it("is strict", () => {
    expect(newsletterAdminExportSchema.safeParse({ status: "pending", extra: 1 }).success).toBe(
      false,
    );
    expect(newsletterAdminExportSchema.safeParse({ locale: "en" }).success).toBe(true);
  });
});

describe("summarizeNewsletterCounts", () => {
  const rows = [
    { status: "active", locale: "pt-PT", total: 3 },
    { status: "pending", locale: "en", total: 2 },
    { status: "active", locale: "en", total: 1 },
  ] as const;

  it("counts by status and locale", () => {
    const result = summarizeNewsletterCounts([...rows], {});
    expect(result.byStatus).toEqual({ pending: 2, active: 4, unsubscribed: 0 });
    expect(result.byLocale).toEqual({ "pt-PT": 3, en: 3, es: 0 });
  });

  it("applies the other dimension as filter", () => {
    const result = summarizeNewsletterCounts([...rows], { status: "active", locale: "en" });
    expect(result.byStatus).toEqual({ pending: 2, active: 1, unsubscribed: 0 });
    expect(result.byLocale).toEqual({ "pt-PT": 3, en: 1, es: 0 });
  });
});
