import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  handleStripeWebhook,
  type WebhookHandlerDeps,
} from "@/lib/erp/payments/gateway/webhook/handler";
import {
  WEBHOOK_MAX_BODY_BYTES,
  WebhookEnv,
  type IngestRpc,
} from "@/lib/erp/payments/gateway/webhook/ingest";
import { logError } from "@/lib/shared/logger";
import { createFakePaymentGateway } from "@/lib/shared/payments/fake";
import { NOW, NOW_SECONDS, SECRET_A, eventBody, header } from "@/lib/shared/payments/test-helpers";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const EVENT_UUID = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const env: Record<string, string> = {
  [WebhookEnv.SecretKey]: `rk_test_${"a".repeat(20)}`,
  [WebhookEnv.Secrets]: SECRET_A,
};

function deps(values: Record<string, string> = env) {
  const rpc = vi.fn<IngestRpc>(async () => ({
    event_id: EVENT_UUID,
    state: "received",
    duplicate: false,
  }));
  const built: WebhookHandlerDeps = {
    readEnv: (name) => values[name],
    rpc,
    now: () => NOW,
    createGateway: () => createFakePaymentGateway({ keepOtherLivemode: true }),
  };
  return { built, rpc };
}

const body = eventBody("checkout.session.completed", {
  id: "cs_1",
  payment_status: "paid",
  amount_total: 100,
  currency: "eur",
  payment_intent: "pi_1",
});

const post = (text: string, headers: Record<string, string> = {}) =>
  new Request("https://example.test/api/webhooks/stripe", {
    method: "POST",
    body: text,
    headers: { "stripe-signature": header(SECRET_A, NOW_SECONDS, text), ...headers },
  });

describe("handleStripeWebhook", () => {
  it("accepts a signed event", async () => {
    const { built, rpc } = deps();
    const response = await handleStripeWebhook(post(body), built);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it.each(["GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])(
    "answers 405 to %s",
    async (method) => {
      const { built, rpc } = deps();
      const response = await handleStripeWebhook(
        new Request("https://example.test/x", { method }),
        built,
      );
      expect(response.status).toBe(405);
      expect(response.headers.get("Allow")).toBe("POST");
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("answers 413 when the stream passes the limit without a content-length", async () => {
    const { built, rpc } = deps();
    const chunk = new Uint8Array(100_000);
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(chunk);
      },
    });
    const request = new Request("https://example.test/x", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    const response = await handleStripeWebhook(request, built);
    expect(response.status).toBe(413);
    expect(pulls).toBeLessThan(10);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 413 for a declared length over the limit and 400 for an invalid one", async () => {
    const { built, rpc } = deps();
    const large = await handleStripeWebhook(
      post(body, { "content-length": String(WEBHOOK_MAX_BODY_BYTES + 1) }),
      built,
    );
    expect(large.status).toBe(413);
    const invalid = await handleStripeWebhook(post(body, { "content-length": "abc" }), built);
    expect(invalid.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 500 with a fixed log code when the configuration is invalid", async () => {
    const { built, rpc } = deps({});
    const response = await handleStripeWebhook(post(body), built);
    expect(response.status).toBe(500);
    expect(logError).toHaveBeenCalledWith("stripe_webhook_route", "config_invalid");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 400 for a bad signature", async () => {
    const { built } = deps();
    const response = await handleStripeWebhook(
      post(body, { "stripe-signature": "t=1,v1=00" }),
      built,
    );
    expect(response.status).toBe(400);
  });
});
