import { describe, expect, it } from "vitest";
import {
  isIssuedDateAllowed,
  isRealDate,
  registerInvoiceSchema,
  todayInLisbon,
  voidInvoiceSchema,
} from "./invoices-schemas";
import { InvoiceKind } from "./invoices-types";

const valid = {
  orderId: "11111111-1111-4111-8111-111111111111",
  orderVersion: 3,
  kind: InvoiceKind.Invoice,
  series: " A ",
  number: " 2026/15 ",
  issuedAt: "2020-11-30",
  issuerRef: "Software X",
  attachmentId: "22222222-2222-4222-8222-222222222222",
};
const creditsInvoiceId = "33333333-3333-4333-8333-333333333333";

describe("registerInvoiceSchema", () => {
  it("trims series and number", () => {
    const parsed = registerInvoiceSchema.parse(valid);
    expect(parsed.series).toBe("A");
    expect(parsed.number).toBe("2026/15");
  });

  it("allows an empty series", () => {
    expect(registerInvoiceSchema.safeParse({ ...valid, series: "" }).success).toBe(true);
  });

  it("rejects an empty number, a bad date and an unknown kind", () => {
    expect(registerInvoiceSchema.safeParse({ ...valid, number: "  " }).success).toBe(false);
    expect(registerInvoiceSchema.safeParse({ ...valid, issuedAt: "30/11/2026" }).success).toBe(
      false,
    );
    expect(registerInvoiceSchema.safeParse({ ...valid, kind: "receipt" }).success).toBe(false);
  });

  it("requires an attachment id", () => {
    expect(registerInvoiceSchema.safeParse({ ...valid, attachmentId: "" }).success).toBe(false);
  });

  it("needs the credited invoice for a credit note and refuses one on an invoice", () => {
    const credit = { ...valid, kind: InvoiceKind.CreditNote };
    expect(registerInvoiceSchema.safeParse(credit).success).toBe(false);
    expect(registerInvoiceSchema.safeParse({ ...credit, creditsInvoiceId }).success).toBe(true);
    expect(registerInvoiceSchema.safeParse({ ...valid, creditsInvoiceId }).success).toBe(false);
  });
});

describe("invoice dates", () => {
  it("rejects impossible calendar dates", () => {
    expect(isRealDate("2026-02-30")).toBe(false);
    expect(isRealDate("2026-02-28")).toBe(true);
  });

  it("rejects future dates in the Lisbon calendar", () => {
    const now = new Date("2026-11-30T23:30:00Z");
    expect(todayInLisbon(now)).toBe("2026-11-30");
    expect(isIssuedDateAllowed("2026-11-30", now)).toBe(true);
    expect(isIssuedDateAllowed("2026-12-01", now)).toBe(false);
    expect(registerInvoiceSchema.safeParse({ ...valid, issuedAt: "2999-01-01" }).success).toBe(
      false,
    );
  });
});

describe("voidInvoiceSchema", () => {
  it("requires a reason of at least three characters", () => {
    const invoiceId = "11111111-1111-4111-8111-111111111111";
    expect(voidInvoiceSchema.safeParse({ invoiceId, reason: "ab" }).success).toBe(false);
    expect(voidInvoiceSchema.safeParse({ invoiceId, reason: "erro de número" }).success).toBe(true);
  });
});
