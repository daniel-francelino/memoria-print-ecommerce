import { describe, expect, it } from "vitest";
import { podShipmentInput } from "@/lib/erp/pod/shipments-schemas";
import {
  POD_CARRIER_MAX,
  POD_QUANTITY_MAX,
  POD_SHIPMENT_ITEMS_MAX,
  podShipmentRecordSchema,
  podShipmentViewOf,
} from "@/lib/erp/pod/shipments-types";

const POD_ORDER = "2f0c8c1e-6a0e-4b7a-9d57-0c5d6d2b1a11";
const ITEM = "7b1f6d52-3c0a-4a9e-8f33-5f2f8a9d4c22";

const base = {
  podOrderId: POD_ORDER,
  version: 3,
  carrier: "  CTT  ",
  trackingCode: " AB123 ",
  trackingUrl: null,
  items: null,
};

describe("podShipmentInput", () => {
  it("trims carrier and code and accepts no url and no items", () => {
    const parsed = podShipmentInput.parse(base);
    expect(parsed.carrier).toBe("CTT");
    expect(parsed.trackingCode).toBe("AB123");
    expect(parsed.trackingUrl).toBeNull();
    expect(parsed.items).toBeNull();
  });

  it("turns a blank url into null and accepts https only", () => {
    expect(podShipmentInput.parse({ ...base, trackingUrl: "   " }).trackingUrl).toBeNull();
    expect(
      podShipmentInput.parse({ ...base, trackingUrl: "https://track.example/AB123" }).trackingUrl,
    ).toBe("https://track.example/AB123");
    expect(
      podShipmentInput.safeParse({ ...base, trackingUrl: "http://track.example" }).success,
    ).toBe(false);
    expect(podShipmentInput.safeParse({ ...base, trackingUrl: "not a url" }).success).toBe(false);
  });

  it("rejects unsafe tracking urls", () => {
    const bad = [
      "https://user:pw@track.example/x",
      "https://localhost/x",
      "https://track.example/a b",
      "javascript:alert(1)",
      "ftp://track.example/x",
      'https://track.example/"x"',
      "https://track.example/<x>",
      `https://track.example/${"a".repeat(500)}`,
    ];
    for (const trackingUrl of bad) {
      expect(podShipmentInput.safeParse({ ...base, trackingUrl }).success, trackingUrl).toBe(false);
    }
  });

  it("enforces item limits", () => {
    const item = (index: number) => ({
      itemId: `7b1f6d52-3c0a-4a9e-8f33-5f2f8a9d${String(index).padStart(4, "0")}`,
      quantity: 1,
    });
    const many = (count: number) => Array.from({ length: count }, (_, index) => item(index));
    expect(
      podShipmentInput.safeParse({ ...base, items: many(POD_SHIPMENT_ITEMS_MAX) }).success,
    ).toBe(true);
    expect(
      podShipmentInput.safeParse({ ...base, items: many(POD_SHIPMENT_ITEMS_MAX + 1) }).success,
    ).toBe(false);
    expect(
      podShipmentInput.safeParse({
        ...base,
        items: [{ itemId: ITEM, quantity: POD_QUANTITY_MAX + 1 }],
      }).success,
    ).toBe(false);
    expect(
      podShipmentInput.safeParse({ ...base, items: [{ itemId: ITEM, quantity: 1.5 }] }).success,
    ).toBe(false);
  });

  it("rejects blank or oversized carrier and code", () => {
    expect(podShipmentInput.safeParse({ ...base, carrier: "   " }).success).toBe(false);
    expect(podShipmentInput.safeParse({ ...base, trackingCode: "" }).success).toBe(false);
    expect(
      podShipmentInput.safeParse({ ...base, carrier: "x".repeat(POD_CARRIER_MAX + 1) }).success,
    ).toBe(false);
  });

  it("requires a positive version and a uuid", () => {
    expect(podShipmentInput.safeParse({ ...base, version: 0 }).success).toBe(false);
    expect(podShipmentInput.safeParse({ ...base, podOrderId: "nope" }).success).toBe(false);
  });

  it("validates items: positive quantity, no duplicates, not empty", () => {
    expect(
      podShipmentInput.safeParse({ ...base, items: [{ itemId: ITEM, quantity: 2 }] }).success,
    ).toBe(true);
    expect(
      podShipmentInput.safeParse({ ...base, items: [{ itemId: ITEM, quantity: 0 }] }).success,
    ).toBe(false);
    expect(podShipmentInput.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(
      podShipmentInput.safeParse({
        ...base,
        items: [
          { itemId: ITEM, quantity: 1 },
          { itemId: ITEM, quantity: 1 },
        ],
      }).success,
    ).toBe(false);
  });
});

describe("podShipmentRecordSchema", () => {
  it("maps the database answer to the view", () => {
    const record = podShipmentRecordSchema.parse({
      shipment_id: POD_ORDER,
      fulfillment_id: null,
      state: "shipped",
      version: 5,
      replay: true,
    });
    expect(podShipmentViewOf(record)).toEqual({
      shipmentId: POD_ORDER,
      fulfillmentId: null,
      version: 5,
      replay: true,
    });
  });

  it("rejects an answer without a shipment id", () => {
    expect(
      podShipmentRecordSchema.safeParse({ state: "shipped", version: 1, replay: false }).success,
    ).toBe(false);
  });
});
