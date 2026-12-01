import { describe, expect, it } from "vitest";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import {
  decodeReference,
  encodeReference,
  mapStripeEvent,
} from "@/lib/shared/payments/stripe/events";
import { eventBody } from "@/lib/shared/payments/test-helpers";

const session = {
  id: "cs_1",
  payment_status: "paid",
  amount_total: 5300,
  currency: "eur",
  client_reference_id: "checkout_9f3c-11",
  payment_intent: "pi_1",
};

const dispute = {
  id: "du_1",
  amount: 900,
  currency: "eur",
  status: "needs_response",
  charge: "ch_1",
};

describe("stripe event mapping", () => {
  it("maps a paid completed session to payment.succeeded with money and reference", () => {
    const event = mapStripeEvent(eventBody("checkout.session.completed", session));
    expect(event).toMatchObject({
      provider: "stripe",
      eventId: "evt_1",
      type: "checkout.session.completed",
      apiVersion: "2026-11-18.endive",
      livemode: false,
      kind: "payment.succeeded",
      paymentStatus: "paid",
      money: { amountCents: 5300, currency: "EUR" },
      refs: {
        sessionId: "cs_1",
        paymentId: "pi_1",
        reference: { kind: "checkout", id: "9f3c-11" },
      },
    });
    expect(event.occurredAt.getTime()).toBe((event.raw as { created: number }).created * 1000);
  });

  it.each([
    ["checkout.session.completed", "unpaid", "payment.processing"],
    ["checkout.session.completed", "paid", "payment.succeeded"],
    ["checkout.session.completed", "no_payment_required", "payment.succeeded"],
    ["checkout.session.async_payment_succeeded", "paid", "payment.succeeded"],
    ["checkout.session.async_payment_failed", "unpaid", "payment.failed"],
    ["checkout.session.expired", "unpaid", "session.expired"],
  ])("maps %s with payment_status %s to %s", (type, paymentStatus, kind) => {
    const body = eventBody(type, { ...session, payment_status: paymentStatus });
    expect(mapStripeEvent(body).kind).toBe(kind);
  });

  it.each([
    [["card"], "card", { type: "card" }],
    [["mb_way"], "mbway", { type: "mb_way" }],
    [["multibanco"], "transfer", { type: "multibanco" }],
    [["customer_balance"], "transfer", { type: "customer_balance" }],
    [["klarna"], "other", { type: "klarna" }],
    [["card", "mb_way"], "other", undefined],
    [[], "other", undefined],
    [["BAD TYPE"], "other", undefined],
  ])("maps payment_method_types %j to method %s", (types, method, methodDetail) => {
    const event = mapStripeEvent(
      eventBody("checkout.session.completed", { ...session, payment_method_types: types }),
    );
    expect(event.kind).toBe("payment.succeeded");
    expect(event.method).toBe(method);
    expect(event.methodDetail).toEqual(methodDetail);
  });

  it("keeps the checkout facts of a pending session without a method", () => {
    const event = mapStripeEvent(
      eventBody("checkout.session.completed", {
        ...session,
        payment_status: "unpaid",
        payment_method_types: ["multibanco"],
      }),
    );
    expect(event).toMatchObject({
      kind: "payment.processing",
      paymentStatus: "unpaid",
      money: { amountCents: 5300, currency: "EUR" },
      refs: {
        sessionId: "cs_1",
        paymentId: "pi_1",
        reference: { kind: "checkout", id: "9f3c-11" },
      },
    });
    expect(event.method).toBeUndefined();
  });

  it("maps an async success with the payment intent given as an expanded object", () => {
    const event = mapStripeEvent(
      eventBody("checkout.session.async_payment_succeeded", {
        ...session,
        payment_intent: { id: "pi_obj" },
        payment_method_types: ["multibanco"],
      }),
    );
    expect(event).toMatchObject({
      kind: "payment.succeeded",
      method: "transfer",
      refs: { paymentId: "pi_obj" },
    });
  });

  it("maps a session without amount or payment intent and keeps it unmoneyed", () => {
    const bare = { id: "cs_1", payment_status: "unpaid", client_reference_id: "checkout_9f3c-11" };
    const event = mapStripeEvent(eventBody("checkout.session.expired", bare));
    expect(event.kind).toBe("session.expired");
    expect(event.money).toBeUndefined();
    expect(event.refs.paymentId).toBeUndefined();
  });

  it("maps payment_intent.payment_failed to a non terminal attempt failure", () => {
    const body = eventBody("payment_intent.payment_failed", {
      id: "pi_9",
      amount: 1000,
      currency: "eur",
      metadata: { reference_kind: "receivable", reference_id: "r-7" },
    });
    expect(mapStripeEvent(body)).toMatchObject({
      kind: "payment.attempt_failed",
      money: { amountCents: 1000, currency: "EUR" },
      refs: { paymentId: "pi_9", reference: { kind: "receivable", id: "r-7" } },
    });
  });

  it("maps charge.refunded to the cumulative total, not a delta amount", () => {
    const body = eventBody("charge.refunded", {
      id: "ch_1",
      amount: 5000,
      amount_refunded: 1200,
      currency: "eur",
      payment_intent: "pi_1",
    });
    const event = mapStripeEvent(body);
    expect(event).toMatchObject({
      kind: "charge.refunded",
      refundedTotalCents: 1200,
      currency: "EUR",
      refs: { chargeId: "ch_1", paymentId: "pi_1" },
    });
    expect(event.money).toBeUndefined();
  });

  it.each(["refund.created", "refund.updated", "refund.failed", "charge.refund.updated"])(
    "maps %s to a refund delta with its status",
    (type) => {
      const body = eventBody(type, {
        id: "re_1",
        amount: 700,
        currency: "usd",
        status: "failed",
        charge: "ch_1",
        payment_intent: "pi_1",
      });
      const event = mapStripeEvent(body);
      expect(event).toMatchObject({
        kind: "refund.updated",
        objectStatus: "failed",
        money: { amountCents: 700, currency: "USD" },
        refs: { refundId: "re_1", chargeId: "ch_1", paymentId: "pi_1" },
      });
      expect(event.refundedTotalCents).toBeUndefined();
    },
  );

  it.each([
    ["charge.dispute.created", "dispute.opened"],
    ["charge.dispute.updated", "dispute.updated"],
    ["charge.dispute.closed", "dispute.closed"],
  ])("maps %s to %s", (type, kind) => {
    expect(mapStripeEvent(eventBody(type, dispute))).toMatchObject({
      kind,
      objectStatus: "needs_response",
      money: { amountCents: 900, currency: "EUR" },
      refs: { disputeId: "du_1", chargeId: "ch_1" },
    });
  });

  it("carries the dispute reason and the evidence deadline as ISO UTC", () => {
    const event = mapStripeEvent(
      eventBody("charge.dispute.created", {
        ...dispute,
        reason: "product_not_received",
        evidence_details: { due_by: 1_800_000_000 },
      }),
    );
    expect(event.dispute).toEqual({
      reason: "product_not_received",
      evidenceDueAt: "2027-01-15T08:00:00.000Z",
    });
    expect(mapStripeEvent(eventBody("charge.dispute.created", dispute)).dispute).toBeUndefined();
  });

  it.each(["customer.created", "charge.dispute.funds_withdrawn"])(
    "normalizes unknown type %s as ignored keeping type and raw",
    (type) => {
      const body = eventBody(type, { anything: { goes: true } });
      const event = mapStripeEvent(body);
      expect(event).toMatchObject({
        kind: "ignored",
        reason: "unknown_type",
        type,
        eventId: "evt_1",
        refs: {},
      });
      expect(event.raw).toEqual(JSON.parse(body));
    },
  );

  it("carries livemode", () => {
    const body = eventBody("customer.created", {}, { livemode: true });
    expect(mapStripeEvent(body).livemode).toBe(true);
  });

  it("ignores events of the other mode with livemode_mismatch", () => {
    const live = eventBody("checkout.session.completed", session, { livemode: true });
    const event = mapStripeEvent(live, { expectedLivemode: false });
    expect(event).toMatchObject({ kind: "ignored", reason: "livemode_mismatch", livemode: true });
    expect(mapStripeEvent(live, { expectedLivemode: true }).kind).toBe("payment.succeeded");
    const test = eventBody("checkout.session.completed", session);
    expect(mapStripeEvent(test, { expectedLivemode: true }).reason).toBe("livemode_mismatch");
  });

  it.each([
    ["currency outside the allowlist", { ...session, currency: "jpy" }],
    ["fractional amount", { ...session, amount_total: 10.5 }],
    ["negative amount", { ...session, amount_total: -1 }],
    ["new payment_status value", { ...session, payment_status: "weird" }],
    ["missing required field", { id: "cs_1" }],
  ])("returns an authentic ignored event for an unmappable object: %s", (_name, object) => {
    const body = eventBody("checkout.session.completed", object);
    const event = mapStripeEvent(body);
    expect(event).toMatchObject({
      kind: "ignored",
      reason: "unmappable",
      type: "checkout.session.completed",
      eventId: "evt_1",
    });
    expect(event.raw).toEqual(JSON.parse(body));
  });

  it("ignores unmappable refund and charge objects", () => {
    expect(mapStripeEvent(eventBody("charge.refunded", { id: "ch_1" })).reason).toBe("unmappable");
    const jpy = { id: "ch_1", amount_refunded: 5, currency: "jpy" };
    expect(mapStripeEvent(eventBody("charge.refunded", jpy)).reason).toBe("unmappable");
  });

  it("ignores events without livemode or created", () => {
    const noLivemode = JSON.stringify({ id: "evt_1", type: "x.y", created: 1, data: {} });
    expect(mapStripeEvent(noLivemode).reason).toBe("unmappable");
    const noCreated = JSON.stringify({ id: "evt_1", type: "x.y", livemode: false });
    expect(mapStripeEvent(noCreated).reason).toBe("unmappable");
  });

  it.each([
    ["not json", "not json"],
    ["array", "[]"],
    ["empty object", "{}"],
    ["no type", JSON.stringify({ id: "evt_1", created: 1, livemode: false })],
    ["no id", JSON.stringify({ type: "x", created: 1, livemode: false })],
  ])("throws payload_invalid only for a body that is not an event: %s", (_name, body) => {
    try {
      mapStripeEvent(body);
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(PaymentError);
      expect((error as PaymentError).code).toBe(PaymentErrorCode.PayloadInvalid);
      expect((error as PaymentError).retryable).toBe(false);
    }
  });

  it("encodes and decodes references", () => {
    const reference = { kind: "receivable", id: "a-b_c" } as const;
    expect(encodeReference(reference)).toBe("receivable_a-b_c");
    expect(decodeReference("receivable_a-b_c")).toEqual(reference);
    expect(decodeReference("other_1")).toBeUndefined();
    expect(decodeReference("checkout_")).toBeUndefined();
    expect(decodeReference(null)).toBeUndefined();
    expect(decodeReference(null, { reference_kind: "checkout", reference_id: "x" })).toEqual({
      kind: "checkout",
      id: "x",
    });
  });
});
