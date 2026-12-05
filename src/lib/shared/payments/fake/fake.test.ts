import { describe, expect, it } from "vitest";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import {
  FAKE_WEBHOOK_SECRET,
  FakeFailure,
  createFakePaymentGateway,
  signFakeWebhook,
} from "@/lib/shared/payments/fake";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { NOW, NOW_SECONDS, eventBody, header } from "@/lib/shared/payments/test-helpers";
import type { CreateSessionInput, RefundInput } from "@/lib/shared/payments/types";

const HOUR = 60 * 60 * 1000;

const input: CreateSessionInput = {
  reference: { kind: "checkout", id: "c-1" },
  idempotencyKey: "key-1",
  currency: "EUR",
  lines: [{ name: "Print", unitAmountCents: 2400, quantity: 2 }],
  shipping: { name: "Shipping", amountCents: 500 },
  customerEmail: null,
  allowedMethods: [],
  locale: null,
  expiresAt: new Date(HOUR),
  successUrl: "https://example.com/ok",
  cancelUrl: "https://example.com/no",
};

const refundInput: RefundInput = {
  paymentId: "pi_fake_cs_test_fake1",
  money: { amountCents: 100, currency: "EUR" },
  idempotencyKey: "r-1",
  refundRowId: "5b0f5a52-2f0a-4a64-9d0b-0d0f6a1c2b3d",
  reference: null,
};

async function errorOf(promise: Promise<unknown>): Promise<PaymentError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PaymentError) return error;
    throw error;
  }
  throw new Error("expected failure");
}

async function paidGateway() {
  const gateway = createFakePaymentGateway();
  const session = await gateway.createCheckoutSession(input);
  gateway.markPaid(session.externalId);
  return { gateway, session };
}

describe("fake payment gateway", () => {
  it("creates deterministic sessions and is idempotent on the same key", async () => {
    const gateway = createFakePaymentGateway();
    const first = await gateway.createCheckoutSession(input);
    const again = await gateway.createCheckoutSession(input);
    expect(first.externalId).toBe("cs_test_fake1");
    expect(again).toEqual(first);
    expect(gateway.sessionCount).toBe(1);
    const other = await gateway.createCheckoutSession({ ...input, idempotencyKey: "key-2" });
    expect(other.externalId).toBe("cs_test_fake2");
  });

  it("reports idempotency conflict for the same key with different input", async () => {
    const gateway = createFakePaymentGateway();
    await gateway.createCheckoutSession(input);
    const error = await errorOf(gateway.createCheckoutSession({ ...input, currency: "USD" }));
    expect(error.code).toBe(PaymentErrorCode.IdempotencyConflict);
  });

  it("retrieves state, total in cents and payment after markPaid", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession({ ...input, allowedMethods: ["card"] });
    const open = await gateway.retrieveSession(session.externalId);
    expect(open).toMatchObject({
      status: "open",
      paymentStatus: "unpaid",
      money: { amountCents: 5300, currency: "EUR" },
      paymentId: null,
      paymentMethodTypes: ["card"],
    });
    gateway.markPaid(session.externalId);
    const paid = await gateway.retrieveSession(session.externalId);
    expect(paid).toMatchObject({ status: "complete", paymentStatus: "paid" });
    expect(paid.paymentId).toBe("pi_fake_cs_test_fake1");
  });

  it("answers 404 for an unknown session and rejects malformed ids", async () => {
    const gateway = createFakePaymentGateway();
    const missing = await errorOf(gateway.retrieveSession("cs_test_nope"));
    expect(missing).toMatchObject({ code: "api_4xx", status: 404 });
    const bad = await errorOf(gateway.retrieveSession("nope"));
    expect(bad.code).toBe(PaymentErrorCode.InvalidRequest);
  });

  it("expires a session by the clock", async () => {
    let current = new Date(0);
    const gateway = createFakePaymentGateway({ now: () => current });
    const session = await gateway.createCheckoutSession(input);
    expect((await gateway.retrieveSession(session.externalId)).status).toBe("open");
    current = new Date(HOUR);
    expect((await gateway.retrieveSession(session.externalId)).status).toBe("expired");
  });

  it("expires an open session, and fails like the real one when it is no longer open", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input);
    await gateway.expireSession(session.externalId, "exp-1");
    expect((await gateway.retrieveSession(session.externalId)).status).toBe("expired");
    const again = await errorOf(gateway.expireSession(session.externalId, "exp-2"));
    expect(again).toMatchObject({ code: "api_4xx", status: 400 });
    const { gateway: paid, session: done } = await paidGateway();
    const onPaid = await errorOf(paid.expireSession(done.externalId, "exp-3"));
    expect(onPaid.code).toBe(PaymentErrorCode.Api4xx);
  });

  it("validates expire arguments", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input);
    const key = await errorOf(gateway.expireSession(session.externalId, ""));
    expect(key.code).toBe(PaymentErrorCode.InvalidRequest);
    const id = await errorOf(gateway.expireSession("", "exp-1"));
    expect(id.code).toBe(PaymentErrorCode.InvalidRequest);
    const unknown = await errorOf(gateway.expireSession("cs_test_nope", "exp-1"));
    expect(unknown.status).toBe(404);
  });

  it("refuses markPaid on an expired session", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input);
    await gateway.expireSession(session.externalId, "exp-1");
    expect(() => gateway.markPaid(session.externalId)).toThrow(PaymentError);
  });

  it("refunds idempotently", async () => {
    const { gateway } = await paidGateway();
    const first = await gateway.refund(refundInput);
    expect(await gateway.refund(refundInput)).toEqual(first);
    const other = { ...refundInput, money: { amountCents: 200, currency: "EUR" } };
    const error = await errorOf(gateway.refund(other));
    expect(error.code).toBe(PaymentErrorCode.IdempotencyConflict);
  });

  it("enforces the refundable balance, currency and an existing paid payment", async () => {
    const { gateway } = await paidGateway();
    await gateway.refund({ ...refundInput, money: { amountCents: 5000, currency: "EUR" } });
    const over = {
      ...refundInput,
      idempotencyKey: "r-2",
      money: { amountCents: 301, currency: "EUR" },
    };
    expect((await errorOf(gateway.refund(over))).status).toBe(400);
    const exact = { ...over, idempotencyKey: "r-3", money: { amountCents: 300, currency: "EUR" } };
    await gateway.refund(exact);
    const usd = {
      ...refundInput,
      idempotencyKey: "r-4",
      money: { amountCents: 1, currency: "USD" },
    };
    expect((await errorOf(gateway.refund(usd))).status).toBe(400);
    const unknown = { ...refundInput, idempotencyKey: "r-5", paymentId: "pi_unknown" };
    expect((await errorOf(gateway.refund(unknown))).status).toBe(404);
    const unpaid = createFakePaymentGateway();
    await unpaid.createCheckoutSession(input);
    expect((await errorOf(unpaid.refund(refundInput))).status).toBe(404);
  });

  it.each([
    ["client_error", FakeFailure.ClientError, PaymentErrorCode.Api4xx, false, false],
    ["server_error", FakeFailure.ServerError, PaymentErrorCode.Api5xx, true, true],
    ["timeout", FakeFailure.Timeout, PaymentErrorCode.Timeout, true, true],
    ["malformed", FakeFailure.Malformed, PaymentErrorCode.UnexpectedResponse, false, false],
  ])("simulates %s on every write method", async (_name, failure, code, retryable, unknown) => {
    const gateway = createFakePaymentGateway({ failure });
    const calls = [
      gateway.createCheckoutSession(input),
      gateway.expireSession("cs_test_fake1", "exp-1"),
      gateway.refund(refundInput),
    ];
    for (const call of calls) {
      const error = await errorOf(call);
      expect([error.code, error.retryable, error.outcomeUnknown]).toEqual([
        code,
        retryable,
        unknown,
      ]);
    }
  });

  it.each([
    ["client_error", FakeFailure.ClientError, PaymentErrorCode.Api4xx],
    ["server_error", FakeFailure.ServerError, PaymentErrorCode.Api5xx],
    ["timeout", FakeFailure.Timeout, PaymentErrorCode.Timeout],
    ["malformed", FakeFailure.Malformed, PaymentErrorCode.UnexpectedResponse],
  ])("simulates %s on retrieveSession without outcomeUnknown", async (_name, failure, code) => {
    const gateway = createFakePaymentGateway({ failure });
    const error = await errorOf(gateway.retrieveSession("cs_test_fake1"));
    expect(error.code).toBe(code);
    expect(error.outcomeUnknown).toBe(false);
  });

  it("verifies webhooks signed with the same algorithm", async () => {
    const gateway = createFakePaymentGateway();
    const body = eventBody("checkout.session.expired", {
      id: "cs_1",
      payment_status: "unpaid",
      amount_total: 100,
      currency: "eur",
      client_reference_id: "checkout_c-1",
    });
    const signed = await signFakeWebhook(body, FAKE_WEBHOOK_SECRET, NOW_SECONDS);
    expect(signed).toBe(header(FAKE_WEBHOOK_SECRET, NOW_SECONDS, body));
    const event = await gateway.verifyWebhook(body, signed, [FAKE_WEBHOOK_SECRET], NOW);
    expect(event.kind).toBe("session.expired");
    const tampered = gateway.verifyWebhook(body + " ", signed, [FAKE_WEBHOOK_SECRET], NOW);
    expect((await errorOf(tampered)).code).toBe(PaymentErrorCode.SignatureInvalid);
  });

  it("rejects a zero tolerance at construction", () => {
    expect(() => createFakePaymentGateway({ toleranceSeconds: 0 })).toThrow(PaymentError);
  });
});

describe("validation parity between the fake and the Stripe adapter", () => {
  const NEVER = async (): Promise<Response> => {
    throw new Error("network must not be used");
  };
  const real: PaymentGateway = createStripeGateway({
    secretKey: "rk_test_PARITYKEYVALUE1234567",
    fetch: NEVER,
    now: () => new Date(0),
  });
  const fake = createFakePaymentGateway();

  const sessionCases: [string, Partial<CreateSessionInput>][] = [
    ["currency JPY", { currency: "JPY" }],
    ["no lines", { lines: [] }],
    ["javascript url", { successUrl: "javascript:alert(1)" }],
    ["negative shipping", { shipping: { name: "s", amountCents: -1 } }],
    ["empty reference id", { reference: { kind: "checkout", id: "" } }],
    ["empty idempotency key", { idempotencyKey: "" }],
    ["expiry too soon", { expiresAt: new Date(60 * 1000) }],
    ["expiry too far", { expiresAt: new Date(48 * HOUR) }],
  ];

  it.each(sessionCases)(
    "createCheckoutSession rejects %s with the same code",
    async (_n, patch) => {
      const candidate = { ...input, ...patch };
      const [a, b] = await Promise.all([
        errorOf(real.createCheckoutSession(candidate)),
        errorOf(fake.createCheckoutSession(candidate)),
      ]);
      expect(a.code).toBe(b.code);
    },
  );

  const refundCases: [string, Partial<RefundInput>][] = [
    ["zero amount", { money: { amountCents: 0, currency: "EUR" } }],
    ["currency JPY", { money: { amountCents: 10, currency: "JPY" } }],
    ["empty payment id", { paymentId: "" }],
    ["empty key", { idempotencyKey: "" }],
  ];

  it.each(refundCases)("refund rejects %s with the same code", async (_n, patch) => {
    const candidate = { ...refundInput, ...patch };
    const [a, b] = await Promise.all([
      errorOf(real.refund(candidate)),
      errorOf(fake.refund(candidate)),
    ]);
    expect(a.code).toBe(b.code);
  });

  it.each(["", "cs_1", "cs_test_1/../x"])("session id %j is rejected the same way", async (id) => {
    const [a, b] = await Promise.all([
      errorOf(real.retrieveSession(id)),
      errorOf(fake.retrieveSession(id)),
    ]);
    expect(a.code).toBe(b.code);
    const [c, d] = await Promise.all([
      errorOf(real.expireSession(id, "exp-1")),
      errorOf(fake.expireSession(id, "exp-1")),
    ]);
    expect(c.code).toBe(d.code);
  });

  it("expire key validation matches", async () => {
    const [a, b] = await Promise.all([
      errorOf(real.expireSession("cs_test_1", "")),
      errorOf(fake.expireSession("cs_test_1", "")),
    ]);
    expect(a.code).toBe(b.code);
  });
});
