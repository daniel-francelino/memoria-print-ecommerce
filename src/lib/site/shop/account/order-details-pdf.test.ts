import { describe, expect, it } from "vitest";
import type { AccountOrder } from "@/lib/site/shop/account/account-orders-types";
import {
  buildOrderDetailsPdf,
  orderDetailsFileName,
} from "@/lib/site/shop/account/order-details-pdf";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const PDF_MAGIC = "%PDF-";
const LINE_COUNT = 40;
const PDF_TIMEOUT_MS = 30_000;

const order = (lines: number): AccountOrder => ({
  code: "MP-1001",
  number: "MP-1001",
  status: "paid",
  createdAt: "2026-12-01T10:00:00.000Z",
  confirmedAt: null,
  completedAt: null,
  cancelledAt: null,
  deliveryMethod: "ship",
  currency: "EUR",
  etaMinDays: null,
  etaMaxDays: null,
  chargesCents: 500,
  totalCents: 2500 * lines + 500,
  subtotalCents: 2500 * lines,
  shippingCents: 500,
  taxCents: 0,
  deliveryAddress: {
    name: "Ana Silva",
    line1: "Rua das Flores 1",
    line2: null,
    city: "Porto",
    region: null,
    postalCode: "4000-001",
    country: "PT",
  },
  payment: { method: "card", brand: "Visa", last4: "4242" },
  lines: Array.from({ length: lines }, (_, index) => ({
    name: `Print ${index}`,
    quantity: 1,
    lineCents: 2500,
    productId: "00000000-0000-4000-8000-000000000001",
    variantId: "00000000-0000-4000-8000-000000000002",
    sizeLabel: "30x40 cm",
    image: null,
    unitCents: 2500,
  })),
});

describe("buildOrderDetailsPdf", () => {
  it("builds a PDF named after the order code", { timeout: PDF_TIMEOUT_MS }, async () => {
    const { blob, fileName } = await buildOrderDetailsPdf(
      order(2),
      shopTexts.pt.account.orderDetail,
      "pt",
    );
    const head = await blob.slice(0, PDF_MAGIC.length).text();
    expect(head).toBe(PDF_MAGIC);
    expect(fileName).toBe("order-MP-1001.pdf");
  });

  it("paginates long orders without failing", { timeout: PDF_TIMEOUT_MS }, async () => {
    const { blob } = await buildOrderDetailsPdf(
      order(LINE_COUNT),
      shopTexts.en.account.orderDetail,
      "en",
    );
    expect(blob.size).toBeGreaterThan(0);
  });

  it("strips unsafe characters from the file name", () => {
    expect(orderDetailsFileName("../MP 1/2")).toBe("order-MP12.pdf");
  });
});
