import { describe, expect, it } from "vitest";
import { buildNewsletterCsv, escapeCsvCell, newsletterCsvFileName } from "./newsletter-admin-csv";
import type { NewsletterExportRow } from "./newsletter-admin-types";

const row = (overrides: Partial<NewsletterExportRow> = {}): NewsletterExportRow => ({
  email: "ana@example.com",
  status: "active",
  locale: "pt-PT",
  source: "home_newsletter",
  createdAt: "2027-02-02T10:00:00Z",
  consentTextVersion: "v1",
  consentedAt: "2027-02-02T10:00:00Z",
  confirmedAt: null,
  ...overrides,
});

describe("escapeCsvCell", () => {
  it.each(["=SUM(A1)", "+1", "-1", "@cmd", "\tx", "\rx"])("neutralizes %j", (value) => {
    expect(escapeCsvCell(value)).toBe(`"'${value}"`);
  });

  it("quotes and doubles inner quotes", () => {
    expect(escapeCsvCell('a"b,c')).toBe('"a""b,c"');
  });

  it("leaves safe values untouched apart from quoting", () => {
    expect(escapeCsvCell("ana@example.com")).toBe('"ana@example.com"');
  });
});

describe("buildNewsletterCsv", () => {
  it("writes BOM, header and CRLF lines with only allowed columns", () => {
    const csv = buildNewsletterCsv([row()]);
    const [header, line] = csv.replace("﻿", "").split("\r\n");
    expect(csv.startsWith("﻿")).toBe(true);
    expect(header).toBe(
      '"email","status","locale","source","consent_text_version","consented_at","confirmed_at","created_at"',
    );
    expect(line).toBe(
      '"ana@example.com","active","pt-PT","home_newsletter","v1","2027-02-02T10:00:00Z","","2027-02-02T10:00:00Z"',
    );
    expect(csv).not.toMatch(/hash|ip/i);
  });

  it("escapes injection in the email cell", () => {
    expect(buildNewsletterCsv([row({ email: "=cmd@x.com" })])).toContain('"\'=cmd@x.com"');
  });
});

describe("newsletterCsvFileName", () => {
  it("uses the local date", () => {
    expect(newsletterCsvFileName(new Date(2027, 0, 5))).toBe("newsletter-2027-01-05.csv");
  });
});
