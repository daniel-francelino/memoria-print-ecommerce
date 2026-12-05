import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { legalDocumentPublishInput, shopSettingsInput } from "@/lib/shared/shop/schemas";
import {
  CHECKOUT_TRANSITIONS,
  CheckoutState,
  canTransitionCheckout,
  checkoutSubtotalCents,
  checkoutTotalCents,
} from "@/lib/shared/shop/types";

const MIGRATION = "supabase/migrations/20270102000100_shop_tables.sql";

describe("checkout state machine", () => {
  it("matches the transitions listed in the SQL guard", () => {
    const sql = readFileSync(MIGRATION, "utf8").split(String.fromCharCode(13)).join("");
    const guard = sql.slice(sql.indexOf("array[\n         'created>awaiting_payment'"));
    const listed = guard.slice(0, guard.indexOf("]"));
    const fromSql = [...listed.matchAll(/'([a-z_]+)>([a-z_]+)'/g)].map((m) => `${m[1]}>${m[2]}`);
    const fromTs = Object.entries(CHECKOUT_TRANSITIONS).flatMap(([from, targets]) =>
      targets.map((to) => `${from}>${to}`),
    );
    expect(fromSql.sort()).toEqual(fromTs.sort());
  });

  it("lists every state of the SQL CHECK", () => {
    const sql = readFileSync(MIGRATION, "utf8").split(String.fromCharCode(13)).join("");
    const check = sql.match(/shop_checkouts_state_check\s+check \(state in \(([^)]*)\)/)?.[1] ?? "";
    const fromSql = [...check.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(fromSql.sort()).toEqual(Object.values(CheckoutState).sort());
  });

  it("honours late payment, never leaves failed and never skips payment", () => {
    expect(canTransitionCheckout(CheckoutState.Expired, CheckoutState.Paid)).toBe(true);
    expect(canTransitionCheckout(CheckoutState.Expired, CheckoutState.Review)).toBe(true);
    expect(canTransitionCheckout(CheckoutState.Expired, CheckoutState.AwaitingPayment)).toBe(false);
    expect(canTransitionCheckout(CheckoutState.Failed, CheckoutState.AwaitingPayment)).toBe(false);
    expect(canTransitionCheckout(CheckoutState.Created, CheckoutState.Paid)).toBe(false);
    expect(canTransitionCheckout(CheckoutState.AwaitingPayment, CheckoutState.Paid)).toBe(true);
  });
});

describe("checkout totals", () => {
  const lines = [
    {
      variantId: "v1",
      sku: "A",
      name: "Print A",
      unitCents: 1500,
      quantity: 2,
      lineCents: 3000,
      priceRowId: "p1",
      priceRevision: 1,
    },
    {
      variantId: "v2",
      sku: "B",
      name: "Print B",
      unitCents: 999,
      quantity: 1,
      lineCents: 999,
      priceRowId: "p2",
      priceRevision: 3,
    },
  ];

  it("sums line totals", () => {
    expect(checkoutSubtotalCents(lines)).toBe(3999);
  });

  it("adds tax only when it is not already included", () => {
    const base = { subtotalCents: 3999, shippingCents: 500, taxCents: 800 };
    expect(checkoutTotalCents({ ...base, taxIncluded: true })).toBe(4499);
    expect(checkoutTotalCents({ ...base, taxIncluded: false })).toBe(5299);
  });
});

describe("shop schemas", () => {
  it("rejects an empty or unknown settings patch and a checkout ttl below the gateway minimum", () => {
    expect(shopSettingsInput.safeParse({ patch: {}, version: 1 }).success).toBe(false);
    expect(shopSettingsInput.safeParse({ patch: { other: 1 }, version: 1 }).success).toBe(false);
    expect(
      shopSettingsInput.safeParse({ patch: { checkout_ttl_minutes: 30 }, version: 1 }).success,
    ).toBe(false);
    expect(
      shopSettingsInput.safeParse({ patch: { checkout_ttl_minutes: 31 }, version: 1 }).success,
    ).toBe(true);
  });

  it("accepts the two customer switches as strict booleans", () => {
    for (const key of ["customer_cancellation_enabled", "customer_invoices_enabled"]) {
      expect(shopSettingsInput.safeParse({ patch: { [key]: true }, version: 1 }).success).toBe(
        true,
      );
      expect(shopSettingsInput.safeParse({ patch: { [key]: false }, version: 1 }).success).toBe(
        true,
      );
      expect(shopSettingsInput.safeParse({ patch: { [key]: "true" }, version: 1 }).success).toBe(
        false,
      );
      expect(shopSettingsInput.safeParse({ patch: { [key]: null }, version: 1 }).success).toBe(
        false,
      );
    }
  });

  it("accepts only a lowercase sha-256 hex hash and a known kind", () => {
    const ok = {
      kind: "terms",
      locale: "pt-BR",
      label: "v1",
      contentHash: "a".repeat(64),
      sourceRef: null,
    };
    expect(legalDocumentPublishInput.safeParse(ok).success).toBe(true);
    expect(
      legalDocumentPublishInput.safeParse({ ...ok, contentHash: "A".repeat(64) }).success,
    ).toBe(false);
    expect(legalDocumentPublishInput.safeParse({ ...ok, kind: "cookies" }).success).toBe(false);
  });
});
