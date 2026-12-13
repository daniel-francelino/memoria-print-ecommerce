import { describe, expect, it } from "vitest";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import { STRIPE_API_VERSION } from "@/lib/shared/payments/stripe/endpoints";
import {
  createStripeGateway,
  type StripeFetch,
  type StripeGatewayConfig,
} from "@/lib/shared/payments/stripe/stripe-gateway";
import { NOW, NOW_SECONDS, SECRET_A, eventBody, header } from "@/lib/shared/payments/test-helpers";
import type { CreateSessionInput, RefundInput } from "@/lib/shared/payments/types";

const KEY = "rk_test_SUPERSECRETKEYVALUE123";
const LIVE_KEY = "rk_live_SUPERSECRETKEYVALUE123";
const EXPIRES_MS = 2_000_000_000_000;
const CLOCK = () => new Date(EXPIRES_MS - 60 * 60 * 1000);

const input: CreateSessionInput = {
  reference: { kind: "checkout", id: "c-1" },
  idempotencyKey: "idem-1",
  currency: "EUR",
  lines: [{ name: "Foto & Moldura 30x40", unitAmountCents: 2400, quantity: 2 }],
  shipping: { name: "Envio", amountCents: 500 },
  customerEmail: "a+b@example.com",
  allowedMethods: ["card"],
  locale: "pt",
  expiresAt: new Date(EXPIRES_MS),
  successUrl: "https://example.com/ok?c=1",
  cancelUrl: "https://example.com/no",
};

const refundInput: RefundInput = {
  paymentId: "pi_1",
  money: { amountCents: 700, currency: "EUR" },
  idempotencyKey: "refund-1",
  refundRowId: "5b0f5a52-2f0a-4a64-9d0b-0d0f6a1c2b3d",
  reference: { kind: "checkout", id: "c-1" },
};

type Call = { url: string; init: RequestInit };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function recorder(handler: (call: Call, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn: StripeFetch = async (url, init) => {
    const call = { url, init };
    calls.push(call);
    return handler(call, calls.length);
  };
  return { calls, fetchFn };
}

const sessionJson = {
  id: "cs_test_1",
  url: "https://checkout.stripe.com/c/pay/cs_test_1",
  status: "open",
  payment_status: "unpaid",
  expires_at: 2_000_000_000,
  amount_total: 5300,
  currency: "eur",
  client_reference_id: "checkout_c-1",
  payment_intent: null,
  payment_method_types: ["card"],
  livemode: false,
};

async function failure(promise: Promise<unknown>): Promise<PaymentError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof PaymentError) return error;
    throw error;
  }
  throw new Error("expected failure");
}

function gatewayWith(fetchFn: StripeFetch, extra: Partial<StripeGatewayConfig> = {}) {
  return createStripeGateway({ secretKey: KEY, fetch: fetchFn, now: CLOCK, ...extra });
}

function abortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}

const hang: StripeFetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(abortError()));
  });

describe("stripe gateway: create session", () => {
  it("sends a form-urlencoded body with the required headers", async () => {
    const { calls, fetchFn } = recorder(() => json(200, sessionJson));
    const session = await gatewayWith(fetchFn).createCheckoutSession(input);
    expect(session).toEqual({
      externalId: "cs_test_1",
      url: "https://checkout.stripe.com/c/pay/cs_test_1",
      expiresAt: new Date(EXPIRES_MS),
      status: "open",
    });
    const call = calls[0];
    expect(call?.url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(call?.init.method).toBe("POST");
    expect(call?.init.redirect).toBe("error");
    const headers = call?.init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("idem-1");
    expect(headers["Stripe-Version"]).toBe(STRIPE_API_VERSION);
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(headers["Authorization"]).toBe(`Bearer ${KEY}`);
    const form = new URLSearchParams(String(call?.init.body));
    expect(form.get("mode")).toBe("payment");
    expect(form.get("client_reference_id")).toBe("checkout_c-1");
    expect(form.get("metadata[reference_kind]")).toBe("checkout");
    expect(form.get("payment_intent_data[metadata][reference_id]")).toBe("c-1");
    expect(form.get("line_items[0][price_data][currency]")).toBe("eur");
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("2400");
    expect(form.get("line_items[0][quantity]")).toBe("2");
    expect(form.get("line_items[0][price_data][product_data][name]")).toBe("Foto & Moldura 30x40");
    expect(form.get("line_items[1][price_data][unit_amount]")).toBe("500");
    expect(form.get("customer_email")).toBe("a+b@example.com");
    expect(form.get("allowed_payment_method_types[0]")).toBe("card");
    expect(form.has("payment_method_types[0]")).toBe(false);
    expect(form.get("expires_at")).toBe("2000000000");
    expect(form.get("locale")).toBe("pt");
  });

  it("escapes special characters in the raw body", async () => {
    const { calls, fetchFn } = recorder(() => json(200, sessionJson));
    await gatewayWith(fetchFn).createCheckoutSession(input);
    const raw = String(calls[0]?.init.body);
    expect(raw).toContain("line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=2400");
    expect(raw).toContain("Foto+%26+Moldura+30x40");
    expect(raw).toContain("customer_email=a%2Bb%40example.com");
    expect(raw).not.toContain(" ");
  });

  it("reuses the same Idempotency-Key and body on a retry", async () => {
    const { calls, fetchFn } = recorder((_c, n) =>
      n === 1 ? json(503, { error: { type: "api_error" } }) : json(200, sessionJson),
    );
    const gateway = gatewayWith(fetchFn);
    const first = await failure(gateway.createCheckoutSession(input));
    expect(first.retryable).toBe(true);
    await gateway.createCheckoutSession(input);
    const keys = calls.map((c) => (c.init.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys).toEqual(["idem-1", "idem-1"]);
    expect(calls[0]?.init.body).toBe(calls[1]?.init.body);
  });

  it("omits shipping when zero and the optional fields when absent", async () => {
    const { calls, fetchFn } = recorder(() => json(200, sessionJson));
    await gatewayWith(fetchFn).createCheckoutSession({
      ...input,
      shipping: { name: "Envio", amountCents: 0 },
      customerEmail: null,
      locale: null,
      allowedMethods: [],
    });
    const form = new URLSearchParams(String(calls[0]?.init.body));
    expect(form.has("line_items[1][quantity]")).toBe(false);
    expect(form.has("customer_email")).toBe(false);
    expect(form.has("locale")).toBe(false);
    expect(form.has("allowed_payment_method_types[0]")).toBe(false);
  });

  it.each([
    ["pt-BR", "pt-BR"],
    ["en-GB", "en-GB"],
    ["xx", null],
    ["pt_BR", null],
    ["PT", null],
    ["auto; drop", null],
  ])("locale %s is sent as %s (omitted when outside the Stripe list)", async (locale, sent) => {
    const { calls, fetchFn } = recorder(() => json(200, sessionJson));
    await gatewayWith(fetchFn).createCheckoutSession({ ...input, locale });
    const form = new URLSearchParams(String(calls[0]?.init.body));
    expect(form.get("locale")).toBe(sent);
  });

  it.each(["JPY", "eur", "KWD", ""])(
    "fails closed for currency %j before any request",
    async (currency) => {
      const { calls, fetchFn } = recorder(() => json(200, sessionJson));
      const error = await failure(
        gatewayWith(fetchFn).createCheckoutSession({ ...input, currency }),
      );
      expect(error.code).toBe(PaymentErrorCode.UnsupportedCurrency);
      expect(calls).toHaveLength(0);
    },
  );

  const badName = "n".repeat(251);
  const badInputs: [string, Partial<CreateSessionInput>][] = [
    ["empty idempotency key", { idempotencyKey: "" }],
    ["idempotency key with space", { idempotencyKey: "has space" }],
    ["idempotency key too long", { idempotencyKey: "k".repeat(256) }],
    ["no lines", { lines: [] }],
    [
      "too many lines",
      {
        lines: Array.from({ length: 51 }, () => ({ name: "x", unitAmountCents: 10, quantity: 1 })),
      },
    ],
    ["fractional unit amount", { lines: [{ name: "x", unitAmountCents: 10.5, quantity: 1 }] }],
    ["zero quantity", { lines: [{ name: "x", unitAmountCents: 10, quantity: 0 }] }],
    ["blank name", { lines: [{ name: " ", unitAmountCents: 10, quantity: 1 }] }],
    ["name too long", { lines: [{ name: badName, unitAmountCents: 10, quantity: 1 }] }],
    ["negative shipping", { shipping: { name: "s", amountCents: -1 } }],
    ["javascript success url", { successUrl: "javascript:alert(1)" }],
    ["plain http success url", { successUrl: "http://example.com/ok" }],
    ["ftp cancel url", { cancelUrl: "ftp://example.com" }],
    ["unparsable cancel url", { cancelUrl: "not a url" }],
    ["url with credentials", { successUrl: "https://user:pass@example.com/ok" }],
    ["method outside pattern", { allowedMethods: ["Card; drop"] }],
    ["invalid email", { customerEmail: "not-an-email" }],
    ["email too long", { customerEmail: `${"a".repeat(250)}@x.io` }],
    ["unknown reference kind", { reference: { kind: "bogus" as "checkout", id: "c-1" } }],
    ["empty reference id", { reference: { kind: "checkout", id: "" } }],
    ["reference id with space", { reference: { kind: "checkout", id: "a b" } }],
    ["reference id too long", { reference: { kind: "checkout", id: "i".repeat(101) } }],
    ["expiry 10 minutes ahead", { expiresAt: new Date(EXPIRES_MS - 50 * 60 * 1000) }],
    ["expiry 25 hours ahead", { expiresAt: new Date(EXPIRES_MS + 24 * 60 * 60 * 1000) }],
    ["expiry in the past", { expiresAt: new Date(0) }],
    ["invalid expiry date", { expiresAt: new Date(Number.NaN) }],
  ];

  it.each(badInputs)("rejects %s before any request", async (_name, override) => {
    const { calls, fetchFn } = recorder(() => json(200, sessionJson));
    const error = await failure(
      gatewayWith(fetchFn).createCheckoutSession({ ...input, ...override }),
    );
    expect(error.code).toBe(PaymentErrorCode.InvalidRequest);
    expect(calls).toHaveLength(0);
  });

  it("accepts the expiry window boundaries", async () => {
    const { fetchFn } = recorder(() => json(200, sessionJson));
    const gateway = gatewayWith(fetchFn);
    const min = new Date(CLOCK().getTime() + 30 * 60 * 1000);
    const max = new Date(CLOCK().getTime() + 24 * 60 * 60 * 1000);
    await gateway.createCheckoutSession({ ...input, expiresAt: min });
    await gateway.createCheckoutSession({ ...input, expiresAt: max });
  });

  it("allows http only for localhost and only when explicitly enabled", async () => {
    const { fetchFn } = recorder(() => json(200, sessionJson));
    const local = { ...input, successUrl: "http://localhost:3000/ok" };
    const strict = await failure(gatewayWith(fetchFn).createCheckoutSession(local));
    expect(strict.code).toBe(PaymentErrorCode.InvalidRequest);
    const open = gatewayWith(fetchFn, { allowLocalhostUrls: true });
    await open.createCheckoutSession(local);
    const remote = { ...input, successUrl: "http://example.com/ok" };
    expect((await failure(open.createCheckoutSession(remote))).code).toBe(
      PaymentErrorCode.InvalidRequest,
    );
    const creds = { ...input, successUrl: "http://user@localhost/ok" };
    expect((await failure(open.createCheckoutSession(creds))).code).toBe(
      PaymentErrorCode.InvalidRequest,
    );
  });

  it("exposes the response payment_method_types for the server to check", async () => {
    const { fetchFn } = recorder(() =>
      json(200, { ...sessionJson, payment_method_types: ["card", "link"] }),
    );
    const state = await gatewayWith(fetchFn).retrieveSession("cs_test_1");
    expect(state.paymentMethodTypes).toEqual(["card", "link"]);
  });

  it("accepts a standard test key for test mode only", () => {
    expect(() => createStripeGateway({ secretKey: "sk_test_abcdefghijklmnopqrstu" })).not.toThrow();
  });

  it.each(["sk_live_abcdefghijklmnopqrstu", "whsec_abcdefghijklmnopqrstu", "", "rk_", "rk_test_x"])(
    "rejects key %j at construction without echoing it",
    (secretKey) => {
      try {
        createStripeGateway({ secretKey });
        throw new Error("expected failure");
      } catch (error) {
        expect(error).toBeInstanceOf(PaymentError);
        expect((error as PaymentError).code).toBe(PaymentErrorCode.ConfigInvalid);
        expect((error as PaymentError).message).not.toContain(secretKey || "never-empty");
      }
    },
  );

  it("rejects a zero webhook tolerance at construction", () => {
    expect(() => createStripeGateway({ secretKey: KEY, webhookToleranceSeconds: 0 })).toThrow(
      PaymentError,
    );
  });
});

describe("stripe gateway: errors", () => {
  it.each([
    [400, PaymentErrorCode.Api4xx, false, false],
    [401, PaymentErrorCode.Api4xx, false, false],
    [404, PaymentErrorCode.Api4xx, false, false],
    [409, PaymentErrorCode.RateLimited, true, true],
    [429, PaymentErrorCode.RateLimited, true, false],
    [500, PaymentErrorCode.Api5xx, true, true],
    [503, PaymentErrorCode.Api5xx, true, true],
  ])("classifies HTTP %i on POST", async (status, code, retryable, unknown) => {
    const { fetchFn } = recorder(() =>
      json(status, { error: { type: "api_error", message: KEY } }),
    );
    const error = await failure(gatewayWith(fetchFn).createCheckoutSession(input));
    expect([error.code, error.retryable, error.outcomeUnknown, error.status]).toEqual([
      code,
      retryable,
      unknown,
      status,
    ]);
  });

  it.each([400, 409])(
    "classifies %i with idempotency_error as a non retryable conflict",
    async (status) => {
      const { fetchFn } = recorder(() => json(status, { error: { type: "idempotency_error" } }));
      const error = await failure(gatewayWith(fetchFn).createCheckoutSession(input));
      expect(error.code).toBe(PaymentErrorCode.IdempotencyConflict);
      expect(error.retryable).toBe(false);
    },
  );

  it("does not flag outcomeUnknown on GET 5xx", async () => {
    const { fetchFn } = recorder(() => json(502, {}));
    const error = await failure(gatewayWith(fetchFn).retrieveSession("cs_test_1"));
    expect(error).toMatchObject({ code: "api_5xx", retryable: true, outcomeUnknown: false });
  });

  it("maps network failure and flags outcomeUnknown on POST only", async () => {
    const { fetchFn } = recorder(() => {
      throw new TypeError("fetch failed " + KEY);
    });
    const post = await failure(gatewayWith(fetchFn).createCheckoutSession(input));
    expect(post).toMatchObject({ code: "network", retryable: true, outcomeUnknown: true });
    expect(post.message).not.toContain(KEY);
    const get = await failure(gatewayWith(fetchFn).retrieveSession("cs_test_1"));
    expect(get).toMatchObject({ code: "network", retryable: true, outcomeUnknown: false });
  });

  it("times out via AbortController and flags outcomeUnknown on POST", async () => {
    const post = await failure(gatewayWith(hang, { timeoutMs: 10 }).createCheckoutSession(input));
    expect(post).toMatchObject({ code: "timeout", retryable: true, outcomeUnknown: true });
    const get = await failure(gatewayWith(hang, { timeoutMs: 10 }).retrieveSession("cs_test_1"));
    expect(get).toMatchObject({ code: "timeout", outcomeUnknown: false });
  });

  it("keeps the timeout running while the body is being read", async () => {
    const slowBody: StripeFetch = async (_url, init) => {
      const stream = new ReadableStream({
        start(controller) {
          init.signal?.addEventListener("abort", () => controller.error(abortError()));
        },
      });
      return new Response(stream, { status: 200 });
    };
    const post = await failure(
      gatewayWith(slowBody, { timeoutMs: 10 }).createCheckoutSession(input),
    );
    expect(post).toMatchObject({ code: "timeout", outcomeUnknown: true });
  });

  it.each([
    ["html body", new Response("<html>secret-body</html>", { status: 200 })],
    ["missing fields", json(200, { id: "cs_test_1" })],
    ["unknown status", json(200, { ...sessionJson, status: "weird" })],
    ["id outside the cs pattern", json(200, { ...sessionJson, id: "evil/../x" })],
    ["no url", json(200, { ...sessionJson, url: null })],
    ["fractional amount", json(200, { ...sessionJson, amount_total: 10.5 })],
  ])("returns unexpected_response for %s, never the raw body", async (_name, response) => {
    const { fetchFn } = recorder(() => response);
    const error = await failure(gatewayWith(fetchFn).createCheckoutSession(input));
    expect(error.code).toBe(PaymentErrorCode.UnexpectedResponse);
    expect(error.outcomeUnknown).toBe(true);
    expect(error.message).not.toContain("secret-body");
  });

  it("never exposes the key or the error body in the message or fields", async () => {
    const { fetchFn } = recorder(() =>
      json(402, { error: { type: "card_error", message: `leak ${KEY} 4242424242424242` } }),
    );
    const error = await failure(gatewayWith(fetchFn).createCheckoutSession(input));
    const dump = JSON.stringify({ ...error, message: error.message, stack: error.stack });
    expect(dump).not.toContain(KEY);
    expect(dump).not.toContain("4242");
  });
});

describe("stripe gateway: retrieve, expire, refund", () => {
  it("retrieves a session by GET with no body", async () => {
    const { calls, fetchFn } = recorder(() =>
      json(200, {
        ...sessionJson,
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_1",
      }),
    );
    const state = await gatewayWith(fetchFn).retrieveSession("cs_test_1");
    expect(calls[0]?.url).toBe("https://api.stripe.com/v1/checkout/sessions/cs_test_1");
    expect(calls[0]?.init.method).toBe("GET");
    expect(calls[0]?.init.body).toBeUndefined();
    expect(state).toEqual({
      externalId: "cs_test_1",
      status: "complete",
      paymentStatus: "paid",
      money: { amountCents: 5300, currency: "EUR" },
      reference: { kind: "checkout", id: "c-1" },
      paymentId: "pi_1",
      paymentMethodTypes: ["card"],
      livemode: false,
    });
  });

  it.each(["", " ", "cs_1", "cs_test_", "cs_test_1/../x", "cs_prod_1", "pi_1", "cs_test_1?x=1"])(
    "rejects session id %j before any request",
    async (externalId) => {
      const { calls, fetchFn } = recorder(() => json(200, sessionJson));
      const gateway = gatewayWith(fetchFn);
      expect((await failure(gateway.retrieveSession(externalId))).code).toBe(
        PaymentErrorCode.InvalidRequest,
      );
      expect((await failure(gateway.expireSession(externalId, "exp-1"))).code).toBe(
        PaymentErrorCode.InvalidRequest,
      );
      expect(calls).toHaveLength(0);
    },
  );

  it("accepts live ids", async () => {
    const { calls, fetchFn } = recorder(() => json(200, { ...sessionJson, id: "cs_live_Ab1" }));
    await gatewayWith(fetchFn).retrieveSession("cs_live_Ab1");
    expect(calls[0]?.url).toBe("https://api.stripe.com/v1/checkout/sessions/cs_live_Ab1");
  });

  it("fails closed when the retrieved session uses a currency outside the allowlist", async () => {
    const { fetchFn } = recorder(() => json(200, { ...sessionJson, currency: "jpy" }));
    const error = await failure(gatewayWith(fetchFn).retrieveSession("cs_test_1"));
    expect(error.code).toBe(PaymentErrorCode.UnexpectedResponse);
  });

  it("returns a null money for a session without totals", async () => {
    const { fetchFn } = recorder(() =>
      json(200, { ...sessionJson, amount_total: null, currency: null }),
    );
    expect((await gatewayWith(fetchFn).retrieveSession("cs_test_1")).money).toBeNull();
  });

  it("expires a session with POST and an idempotency key", async () => {
    const { calls, fetchFn } = recorder(() => json(200, { ...sessionJson, status: "expired" }));
    await gatewayWith(fetchFn).expireSession("cs_test_1", "exp-1");
    expect(calls[0]?.url).toBe("https://api.stripe.com/v1/checkout/sessions/cs_test_1/expire");
    expect((calls[0]?.init.headers as Record<string, string>)["Idempotency-Key"]).toBe("exp-1");
  });

  it.each(["", "has space", "k".repeat(256)])("rejects expire key %j", async (key) => {
    const { calls, fetchFn } = recorder(() => json(200, sessionJson));
    const error = await failure(gatewayWith(fetchFn).expireSession("cs_test_1", key));
    expect(error.code).toBe(PaymentErrorCode.InvalidRequest);
    expect(calls).toHaveLength(0);
  });

  it("maps a 4xx on expire (session not open) to api_4xx", async () => {
    const { fetchFn } = recorder(() => json(400, { error: { type: "invalid_request_error" } }));
    const error = await failure(gatewayWith(fetchFn).expireSession("cs_test_1", "exp-1"));
    expect(error).toMatchObject({ code: "api_4xx", retryable: false });
  });

  it("flags outcomeUnknown on expire timeout", async () => {
    const error = await failure(
      gatewayWith(hang, { timeoutMs: 10 }).expireSession("cs_test_1", "exp-1"),
    );
    expect(error).toMatchObject({ code: "timeout", outcomeUnknown: true });
  });

  it("refunds with integer cents, payment intent and idempotency key", async () => {
    const { calls, fetchFn } = recorder(() =>
      json(200, {
        id: "re_1",
        amount: 700,
        currency: "eur",
        status: "succeeded",
        payment_intent: "pi_1",
      }),
    );
    const refund = await gatewayWith(fetchFn).refund(refundInput);
    expect(refund).toEqual({
      externalId: "re_1",
      status: "succeeded",
      money: { amountCents: 700, currency: "EUR" },
      paymentId: "pi_1",
    });
    expect(calls[0]?.url).toBe("https://api.stripe.com/v1/refunds");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("refund-1");
    const form = new URLSearchParams(String(calls[0]?.init.body));
    expect(form.get("payment_intent")).toBe("pi_1");
    expect(form.get("amount")).toBe("700");
    expect(form.get("metadata[refund_row_id]")).toBe(refundInput.refundRowId);
    expect(form.get("metadata[reference_id]")).toBe("c-1");
  });

  const badRefunds: [string, RefundInput][] = [
    ["zero amount", { ...refundInput, money: { amountCents: 0, currency: "EUR" } }],
    ["fractional amount", { ...refundInput, money: { amountCents: 1.5, currency: "EUR" } }],
    ["empty payment id", { ...refundInput, paymentId: "" }],
    ["payment id of another kind", { ...refundInput, paymentId: "ch_1" }],
    ["empty key", { ...refundInput, idempotencyKey: "" }],
    ["bad reference", { ...refundInput, reference: { kind: "checkout", id: "a b" } }],
  ];

  it.each(badRefunds)("rejects refund with %s before any request", async (_name, item) => {
    const { calls, fetchFn } = recorder(() => json(200, {}));
    expect((await failure(gatewayWith(fetchFn).refund(item))).code).toBe(
      PaymentErrorCode.InvalidRequest,
    );
    expect(calls).toHaveLength(0);
  });

  it("fails closed for a refund currency outside the allowlist", async () => {
    const { calls, fetchFn } = recorder(() => json(200, {}));
    const jpy = { ...refundInput, money: { amountCents: 100, currency: "JPY" } };
    expect((await failure(gatewayWith(fetchFn).refund(jpy))).code).toBe(
      PaymentErrorCode.UnsupportedCurrency,
    );
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["amount", { amount: 999 }],
    ["currency", { currency: "usd" }],
    ["id pattern", { id: "xx_1" }],
  ])("treats a refund response with a different %s as unexpected", async (_name, patch) => {
    const { fetchFn } = recorder(() =>
      json(200, { id: "re_1", amount: 700, currency: "eur", status: "succeeded", ...patch }),
    );
    const error = await failure(gatewayWith(fetchFn).refund(refundInput));
    expect(error).toMatchObject({ code: "unexpected_response", outcomeUnknown: true });
  });

  describe("retrieveReceiptUrl", () => {
    const charge = (receipt_url: string | null) => ({ id: "pi_1", latest_charge: { receipt_url } });

    it("expands the latest charge and returns its hosted receipt", async () => {
      const url = "https://pay.stripe.com/receipts/payment/abc";
      const { calls, fetchFn } = recorder(() => json(200, charge(url)));
      expect(await gatewayWith(fetchFn).retrieveReceiptUrl("pi_1")).toBe(url);
      expect(calls[0]?.url).toContain("/v1/payment_intents/pi_1?expand%5B%5D=latest_charge");
      expect(calls[0]?.init.method).toBe("GET");
    });

    it("returns null when there is no receipt or the host is not Stripe", async () => {
      for (const value of [null, "https://evil.example.com/r", "http://pay.stripe.com/r"]) {
        const { fetchFn } = recorder(() => json(200, charge(value)));
        expect(await gatewayWith(fetchFn).retrieveReceiptUrl("pi_1")).toBeNull();
      }
    });

    it("rejects a malformed payment id before any request", async () => {
      const { calls, fetchFn } = recorder(() => json(200, charge(null)));
      await expect(gatewayWith(fetchFn).retrieveReceiptUrl("../x")).rejects.toThrow();
      expect(calls).toHaveLength(0);
    });
  });

  describe("findRefund", () => {
    const lookup = { paymentId: "pi_1", refundRowId: refundInput.refundRowId };
    const row = (id: string, rowId: string) => ({
      id,
      amount: 700,
      currency: "eur",
      status: "pending",
      payment_intent: "pi_1",
      metadata: { refund_row_id: rowId },
    });

    it("lists by payment intent and returns the refund carrying the row id", async () => {
      const { calls, fetchFn } = recorder(() =>
        json(200, {
          data: [row("re_other", "other"), row("re_1", lookup.refundRowId)],
          has_more: false,
        }),
      );
      const found = await gatewayWith(fetchFn).findRefund(lookup);
      expect(found).toEqual({
        externalId: "re_1",
        status: "pending",
        money: { amountCents: 700, currency: "EUR" },
        paymentId: "pi_1",
      });
      expect(calls[0]?.init.method).toBe("GET");
      expect(calls[0]?.url).toBe("https://api.stripe.com/v1/refunds?payment_intent=pi_1&limit=100");
    });

    it("returns null only when the whole list was read and nothing matches", async () => {
      const none = recorder(() => json(200, { data: [row("re_o", "other")], has_more: false }));
      expect(await gatewayWith(none.fetchFn).findRefund(lookup)).toBeNull();
      const more = recorder(() => json(200, { data: [row("re_o", "other")], has_more: true }));
      expect((await failure(gatewayWith(more.fetchFn).findRefund(lookup))).code).toBe(
        PaymentErrorCode.UnexpectedResponse,
      );
    });

    it("reads a real-shaped list: expanded payment_intent object and extra fields", async () => {
      const { fetchFn } = recorder(() =>
        json(200, {
          object: "list",
          url: "/v1/refunds",
          has_more: true,
          data: [
            {
              ...row("re_1", lookup.refundRowId),
              object: "refund",
              charge: "ch_1",
              created: 1780000000,
              payment_intent: { id: "pi_1", object: "payment_intent" },
              metadata: { refund_row_id: lookup.refundRowId, reference_kind: "receivable" },
            },
            { ...row("re_2", "other"), metadata: {} },
            { ...row("re_3", "other"), metadata: null },
          ],
        }),
      );
      const found = await gatewayWith(fetchFn).findRefund(lookup);
      expect(found).toMatchObject({ externalId: "re_1", paymentId: "pi_1" });
    });

    it("fails when more than one refund carries the same row id", async () => {
      const { fetchFn } = recorder(() =>
        json(200, {
          data: [row("re_1", lookup.refundRowId), row("re_2", lookup.refundRowId)],
          has_more: true,
        }),
      );
      expect((await failure(gatewayWith(fetchFn).findRefund(lookup))).code).toBe(
        PaymentErrorCode.UnexpectedResponse,
      );
    });

    it("fails on a malformed list and on invalid ids before any request", async () => {
      const bad = recorder(() => json(200, { nope: true }));
      expect((await failure(gatewayWith(bad.fetchFn).findRefund(lookup))).code).toBe(
        PaymentErrorCode.UnexpectedResponse,
      );
      const never = recorder(() => json(200, {}));
      await failure(gatewayWith(never.fetchFn).findRefund({ ...lookup, refundRowId: "x" }));
      await failure(gatewayWith(never.fetchFn).findRefund({ ...lookup, paymentId: "ch_1" }));
      expect(never.calls).toHaveLength(0);
    });
  });

  it("flags outcomeUnknown on an HTTP 408 to a refund", async () => {
    const { fetchFn } = recorder(() => json(408, {}));
    const error = await failure(gatewayWith(fetchFn).refund(refundInput));
    expect(error).toMatchObject({ code: "timeout", status: 408, outcomeUnknown: true });
  });

  it("flags outcomeUnknown on refund timeout", async () => {
    const error = await failure(gatewayWith(hang, { timeoutMs: 10 }).refund(refundInput));
    expect(error).toMatchObject({ code: "timeout", retryable: true, outcomeUnknown: true });
  });
});

describe("stripe gateway: verifyWebhook", () => {
  const gateway = createStripeGateway({ secretKey: KEY });
  const session = { id: "cs_1", payment_status: "unpaid", amount_total: 100, currency: "eur" };
  const body = eventBody("checkout.session.expired", session);

  it("verifies and normalizes a valid event", async () => {
    const event = await gateway.verifyWebhook(
      body,
      header(SECRET_A, NOW_SECONDS, body),
      [SECRET_A],
      NOW,
    );
    expect(event).toMatchObject({ kind: "session.expired", apiVersion: "2026-11-18.endive" });
  });

  it("rejects an invalid signature and an old timestamp with typed errors", async () => {
    const wrong = header(SECRET_A, NOW_SECONDS, "x");
    const bad = await failure(gateway.verifyWebhook(body, wrong, [SECRET_A], NOW));
    expect(bad).toMatchObject({ code: "signature_invalid", retryable: false });
    const old = header(SECRET_A, NOW_SECONDS - 400, body);
    const expired = await failure(gateway.verifyWebhook(body, old, [SECRET_A], NOW));
    expect(expired.code).toBe(PaymentErrorCode.SignatureExpired);
  });

  it("returns payload_invalid for a signed body that is not an event", async () => {
    const raw = "not-json";
    const signed = header(SECRET_A, NOW_SECONDS, raw);
    const error = await failure(gateway.verifyWebhook(raw, signed, [SECRET_A], NOW));
    expect(error.code).toBe(PaymentErrorCode.PayloadInvalid);
  });

  it("returns an authentic ignored event instead of failing on unmappable content", async () => {
    const raw = eventBody("checkout.session.completed", { ...session, currency: "jpy" });
    const signed = header(SECRET_A, NOW_SECONDS, raw);
    const event = await gateway.verifyWebhook(raw, signed, [SECRET_A], NOW);
    expect(event).toMatchObject({ kind: "ignored", reason: "unmappable", eventId: "evt_1" });
  });

  it("ignores events of the other mode derived from the key prefix", async () => {
    const liveBody = eventBody("checkout.session.completed", session, { livemode: true });
    const signed = header(SECRET_A, NOW_SECONDS, liveBody);
    const testEvent = await gateway.verifyWebhook(liveBody, signed, [SECRET_A], NOW);
    expect(testEvent).toMatchObject({ kind: "ignored", reason: "livemode_mismatch" });
    const live = createStripeGateway({ secretKey: LIVE_KEY });
    const accepted = await live.verifyWebhook(liveBody, signed, [SECRET_A], NOW);
    expect(accepted.kind).toBe("payment.processing");
    const testBody = eventBody("checkout.session.completed", session);
    const testSigned = header(SECRET_A, NOW_SECONDS, testBody);
    const rejected = await live.verifyWebhook(testBody, testSigned, [SECRET_A], NOW);
    expect(rejected.reason).toBe("livemode_mismatch");
  });

  it("never echoes webhook secrets in errors for a well formed but wrong signature", async () => {
    const wrong = `t=${NOW_SECONDS},v1=${"0".repeat(64)}`;
    const error = await failure(gateway.verifyWebhook(body, wrong, [SECRET_A], NOW));
    expect(error.code).toBe(PaymentErrorCode.SignatureInvalid);
    expect(JSON.stringify({ m: error.message, s: error.stack })).not.toContain(SECRET_A);
  });
});
