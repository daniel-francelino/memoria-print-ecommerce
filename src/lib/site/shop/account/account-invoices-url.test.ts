import { describe, expect, it } from "vitest";
import {
  ACCOUNT_INVOICE_DOWNLOAD_NAME,
  isSafeInvoiceUrl,
} from "@/lib/site/shop/account/account-invoices-types";

describe("isSafeInvoiceUrl", () => {
  it("accepts https in every mode", () => {
    expect(isSafeInvoiceUrl("https://files.example.com/a?sig=1", false)).toBe(true);
    expect(isSafeInvoiceUrl("https://files.example.com/a?sig=1", true)).toBe(true);
  });

  it("accepts http only for local hosts and only in dev", () => {
    expect(isSafeInvoiceUrl("http://localhost:3000/a", true)).toBe(true);
    expect(isSafeInvoiceUrl("http://127.0.0.1:9000/a", true)).toBe(true);
    expect(isSafeInvoiceUrl("http://localhost:3000/a", false)).toBe(false);
    expect(isSafeInvoiceUrl("http://files.example.com/a", true)).toBe(false);
  });

  it("rejects other schemes and malformed values", () => {
    expect(isSafeInvoiceUrl("javascript:alert(1)", true)).toBe(false);
    expect(isSafeInvoiceUrl("data:application/pdf;base64,AA", true)).toBe(false);
    expect(isSafeInvoiceUrl("//files.example.com/a", true)).toBe(false);
    expect(isSafeInvoiceUrl("not a url", true)).toBe(false);
    expect(isSafeInvoiceUrl("", true)).toBe(false);
  });

  it("uses a fixed pdf download name", () => {
    expect(ACCOUNT_INVOICE_DOWNLOAD_NAME).toBe("documento.pdf");
  });
});
