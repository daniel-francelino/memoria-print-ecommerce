import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AppEnv,
  IngestOutcome,
  WebhookEnv,
  ingestStripeWebhook,
  resolveWebhookConfig,
  type IngestDeps,
  type IngestRpc,
} from "@/lib/erp/payments/gateway/webhook/ingest";
import { logError } from "@/lib/shared/logger";
import { createFakePaymentGateway } from "@/lib/shared/payments/fake";
import {
  NOW,
  NOW_SECONDS,
  SECRET_A,
  SECRET_B,
  eventBody,
  header,
} from "@/lib/shared/payments/test-helpers";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const EVENT_UUID = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const ROW_UUID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

const session = {
  id: "cs_test_1",
  payment_status: "paid",
  amount_total: 5300,
  currency: "eur",
  client_reference_id: `receivable_${ROW_UUID}`,
  payment_intent: "pi_1",
  payment_method_types: ["card"],
  customer_details: { email: "ana@example.com", name: "Ana", address: { line1: "Rua A 1" } },
};

const ok = (state = "received", duplicate = false) => ({
  event_id: EVENT_UUID,
  state,
  duplicate,
});

type Payload = Record<string, unknown>;

function build(overrides: { ingest?: () => unknown; process?: () => unknown } = {}) {
  const rpc = vi.fn<IngestRpc>(async (name) => {
    if (name === ServiceRpc.GatewayEventIngest) {
      return overrides.ingest ? overrides.ingest() : ok();
    }
    return overrides.process ? overrides.process() : { state: "processed" };
  });
  const deps: IngestDeps = {
    gateway: createFakePaymentGateway({ keepOtherLivemode: true }),
    secrets: [SECRET_A],
    expectedLivemode: false,
    now: () => NOW,
    rpc,
  };
  return { deps, rpc };
}

const signed = (body: string, secret = SECRET_A, at = NOW_SECONDS) => ({
  rawBody: body,
  signatureHeader: header(secret, at, body),
});

const completed = (object: Record<string, unknown> = session, extra = {}) =>
  eventBody("checkout.session.completed", object, extra);

function storedArgs(rpc: ReturnType<typeof build>["rpc"]): Record<string, unknown> {
  return rpc.mock.calls[0]?.[1] ?? {};
}

function storedPayload(rpc: ReturnType<typeof build>["rpc"]): Payload {
  return storedArgs(rpc)["p_payload"] as Payload;
}

describe("ingestStripeWebhook", () => {
  it("stores the event and then processes it with the expected livemode", async () => {
    const { deps, rpc } = build();
    const result = await ingestStripeWebhook(deps, signed(completed()));
    expect(result).toEqual({ status: 200, outcome: IngestOutcome.Processed });
    expect(rpc.mock.calls.map((call) => call[0])).toEqual([
      ServiceRpc.GatewayEventIngest,
      ServiceRpc.GatewayEventProcess,
    ]);
    expect(rpc.mock.calls[1]?.[1]).toEqual({
      p_event: EVENT_UUID,
      p_expected_livemode: false,
    });
  });

  it("accepts a rotated secret from the list", async () => {
    const { deps } = build();
    deps.secrets = [SECRET_B, SECRET_A];
    const result = await ingestStripeWebhook(deps, signed(completed()));
    expect(result.status).toBe(200);
  });

  it("rejects an invalid signature with 400 and writes nothing", async () => {
    const { deps, rpc } = build();
    const result = await ingestStripeWebhook(deps, signed(completed(), SECRET_B));
    expect(result).toEqual({ status: 400, outcome: IngestOutcome.SignatureRejected });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects an expired signature with 400 and writes nothing", async () => {
    const { deps, rpc } = build();
    const result = await ingestStripeWebhook(
      deps,
      signed(completed(), SECRET_A, NOW_SECONDS - 3600),
    );
    expect(result.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a tampered body and a missing header", async () => {
    const { deps, rpc } = build();
    const good = signed(completed());
    const tampered = { ...good, rawBody: good.rawBody.replace("5300", "1") };
    expect((await ingestStripeWebhook(deps, tampered)).status).toBe(400);
    const missing = { rawBody: good.rawBody, signatureHeader: null };
    expect((await ingestStripeWebhook(deps, missing)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects an authentic body that is not an event with 400", async () => {
    const { deps, rpc } = build();
    const result = await ingestStripeWebhook(deps, signed("not json"));
    expect(result).toEqual({ status: 400, outcome: IngestOutcome.PayloadRejected });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects an oversized body with 413 before verifying", async () => {
    const { deps, rpc } = build();
    const result = await ingestStripeWebhook(deps, signed("x".repeat(300_000)));
    expect(result.status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not process again an event already handled (duplicate delivery)", async () => {
    const { deps, rpc } = build({ ingest: () => ok("processed", true) });
    const result = await ingestStripeWebhook(deps, signed(completed()));
    expect(result).toEqual({ status: 200, outcome: IngestOutcome.AlreadyHandled });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("reprocesses a duplicate that is still received or failed", async () => {
    const { deps, rpc } = build({ ingest: () => ok("failed", true) });
    const result = await ingestStripeWebhook(deps, signed(completed()));
    expect(result.outcome).toBe(IngestOutcome.Processed);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("answers 5xx only when the inbox write fails, and never processes", async () => {
    const thrown = build({
      ingest: () => {
        throw new Error("db down");
      },
    });
    expect(await ingestStripeWebhook(thrown.deps, signed(completed()))).toEqual({
      status: 500,
      outcome: IngestOutcome.InboxFailed,
    });
    expect(thrown.rpc).toHaveBeenCalledTimes(1);
    const malformed = build({ ingest: () => ({ nope: true }) });
    expect((await ingestStripeWebhook(malformed.deps, signed(completed()))).status).toBe(500);
  });

  it("expires the sibling sessions returned by processing, best effort", async () => {
    const { deps } = build({
      process: () => ({
        state: "processed",
        expired_sessions: [
          { session_id: ROW_UUID, external_id: "cs_sib_1" },
          { session_id: EVENT_UUID, external_id: null },
          { session_id: EVENT_UUID, external_id: "cs_sib_2" },
        ],
      }),
    });
    const expire = vi
      .spyOn(deps.gateway, "expireSession")
      .mockRejectedValueOnce(new Error("gateway down"))
      .mockResolvedValue(undefined);
    const result = await ingestStripeWebhook(deps, signed(completed()));
    expect(result).toEqual({ status: 200, outcome: IngestOutcome.Processed });
    expect(expire.mock.calls).toEqual([
      ["cs_sib_1", "expire:cs_sib_1"],
      ["cs_sib_2", "expire:cs_sib_2"],
    ]);
  });

  it("does not expire anything when the event failed or answers no siblings", async () => {
    const failed = build({
      process: () => ({
        state: "failed",
        expired_sessions: [{ session_id: ROW_UUID, external_id: "cs_sib_1" }],
      }),
    });
    const expireFailed = vi.spyOn(failed.deps.gateway, "expireSession");
    await ingestStripeWebhook(failed.deps, signed(completed()));
    expect(expireFailed).not.toHaveBeenCalled();
    const none = build({ process: () => ({ state: "processed", expired_sessions: [] }) });
    const expireNone = vi.spyOn(none.deps.gateway, "expireSession");
    await ingestStripeWebhook(none.deps, signed(completed()));
    expect(expireNone).not.toHaveBeenCalled();
  });

  it("answers 2xx when processing fails after the event was stored", async () => {
    const { deps, rpc } = build({
      process: () => {
        throw new Error("boom");
      },
    });
    const result = await ingestStripeWebhook(deps, signed(completed()));
    expect(result).toEqual({ status: 200, outcome: IngestOutcome.ProcessingFailed });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(logError).toHaveBeenCalledWith("stripe_webhook", IngestOutcome.ProcessingFailed);
  });

  it("logs only fixed codes, never body or secrets", async () => {
    const { deps } = build();
    await ingestStripeWebhook(deps, signed(completed(), SECRET_B));
    const logged = JSON.stringify(vi.mocked(logError).mock.calls);
    expect(logged).not.toContain("ana@example.com");
    expect(logged).not.toContain(SECRET_A);
    expect(logged).not.toContain(SECRET_B);
  });

  it("keeps the real kind of an event from the other livemode and leaves the decision to the SQL", async () => {
    const { deps, rpc } = build();
    const result = await ingestStripeWebhook(deps, signed(completed(session, { livemode: true })));
    expect(result.status).toBe(200);
    expect(storedArgs(rpc)["p_livemode"]).toBe(true);
    expect(storedPayload(rpc)).toMatchObject({
      kind: "payment.succeeded",
      money: { amountCents: 5300, currency: "EUR" },
      refs: { sessionId: "cs_test_1", paymentId: "pi_1" },
    });
    expect(rpc.mock.calls[1]?.[1]).toEqual({
      p_event: EVENT_UUID,
      p_expected_livemode: false,
    });
  });

  it("labels a failed or retry outcome of the processor as processing_failed but answers 200", async () => {
    for (const state of ["failed", "retry"]) {
      const { deps } = build({ process: () => ({ state }) });
      const result = await ingestStripeWebhook(deps, signed(completed()));
      expect(result).toEqual({ status: 200, outcome: IngestOutcome.ProcessingFailed });
    }
  });

  it("processes a redelivery after a failure", async () => {
    let attempt = 0;
    const { deps, rpc } = build({
      ingest: () => ok(attempt === 0 ? "received" : "failed", attempt > 0),
      process: () => {
        attempt += 1;
        if (attempt === 1) throw new Error("boom");
        return { state: "processed" };
      },
    });
    const first = await ingestStripeWebhook(deps, signed(completed()));
    const second = await ingestStripeWebhook(deps, signed(completed()));
    expect(first.outcome).toBe(IngestOutcome.ProcessingFailed);
    expect(second.outcome).toBe(IngestOutcome.Processed);
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it("keeps the kind of unpaid and paid completions and of async success before completion", async () => {
    const kinds: string[] = [];
    const cases: [string, string][] = [
      ["checkout.session.completed", "unpaid"],
      ["checkout.session.completed", "paid"],
      ["checkout.session.async_payment_succeeded", "paid"],
    ];
    for (const [type, paymentStatus] of cases) {
      const { deps, rpc } = build();
      const body = eventBody(type, { ...session, payment_status: paymentStatus });
      await ingestStripeWebhook(deps, signed(body));
      kinds.push(String(storedPayload(rpc)["kind"]));
    }
    expect(kinds).toEqual(["payment.processing", "payment.succeeded", "payment.succeeded"]);
  });

  it("stores two equal refunds without refund_row_id as separate events without the ref", async () => {
    const object = { amount: 500, currency: "eur", status: "succeeded", payment_intent: "pi_1" };
    for (const id of ["re_1", "re_2"]) {
      const { deps, rpc } = build();
      const body = eventBody("refund.updated", { id, ...object }, { id: `evt_${id}` });
      await ingestStripeWebhook(deps, signed(body));
      expect(storedArgs(rpc)["p_event_id"]).toBe(`evt_${id}`);
      expect(storedPayload(rpc)["refs"]).not.toHaveProperty("refundRowId");
    }
  });

  it("includes the api version in the payload", async () => {
    const { deps, rpc } = build();
    await ingestStripeWebhook(deps, signed(completed()));
    expect(storedPayload(rpc)["apiVersion"]).toBe("2026-11-18.endive");
  });

  it("writes a normalized payload without raw or customer data", async () => {
    const { deps, rpc } = build();
    await ingestStripeWebhook(deps, signed(completed()));
    expect(storedArgs(rpc)).toMatchObject({
      p_provider: "stripe",
      p_event_id: "evt_1",
      p_type: "checkout.session.completed",
    });
    const payload = storedPayload(rpc);
    const text = JSON.stringify(payload);
    expect(text).not.toContain("ana@example.com");
    expect(text).not.toContain("Rua A");
    expect(text).not.toContain("customer_details");
    expect(Object.keys(payload).sort()).toEqual([
      "apiVersion",
      "kind",
      "method",
      "methodDetail",
      "money",
      "refs",
    ]);
  });

  it("produces method and methodDetail from a single payment method type", async () => {
    const mb = build();
    await ingestStripeWebhook(
      mb.deps,
      signed(completed({ ...session, payment_method_types: ["mb_way"] })),
    );
    expect(storedPayload(mb.rpc)).toMatchObject({
      method: "mbway",
      methodDetail: { type: "mb_way" },
    });
    const many = build();
    await ingestStripeWebhook(
      many.deps,
      signed(completed({ ...session, payment_method_types: ["card", "mb_way"] })),
    );
    expect(storedPayload(many.rpc)["method"]).toBe("other");
    expect(storedPayload(many.rpc)["methodDetail"]).toBeUndefined();
  });

  it("stores payment.succeeded without paymentId so the SQL opens the exception", async () => {
    const { deps, rpc } = build();
    const withoutIntent: Record<string, unknown> = { ...session };
    delete withoutIntent["payment_intent"];
    const result = await ingestStripeWebhook(deps, signed(completed(withoutIntent)));
    expect(result.status).toBe(200);
    const payload = storedPayload(rpc);
    expect(payload["kind"]).toBe("payment.succeeded");
    expect(payload["refs"]).not.toHaveProperty("paymentId");
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("stores the dispute reason and evidence deadline in the inbox payload", async () => {
    const h = build();
    const body = eventBody("charge.dispute.created", {
      id: "du_1",
      amount: 900,
      currency: "eur",
      status: "needs_response",
      reason: "fraudulent",
      evidence_details: { due_by: 1_800_000_000 },
      charge: "ch_1",
      payment_intent: "pi_1",
    });
    await ingestStripeWebhook(h.deps, signed(body));
    expect(storedPayload(h.rpc)).toMatchObject({
      kind: "dispute.opened",
      dispute: { reason: "fraudulent", evidenceDueAt: "2027-01-15T08:00:00.000Z" },
    });
  });

  it("maps metadata.refund_row_id and carries status, totals and currency", async () => {
    const refund = build();
    const refundBody = eventBody("refund.updated", {
      id: "re_1",
      amount: 500,
      currency: "eur",
      status: "succeeded",
      charge: "ch_1",
      payment_intent: "pi_1",
      metadata: { refund_row_id: ROW_UUID },
    });
    await ingestStripeWebhook(refund.deps, signed(refundBody));
    expect(storedPayload(refund.rpc)).toMatchObject({
      kind: "refund.updated",
      objectStatus: "succeeded",
      money: { amountCents: 500, currency: "EUR" },
      refs: { refundId: "re_1", chargeId: "ch_1", paymentId: "pi_1", refundRowId: ROW_UUID },
    });

    const bad = build();
    const badBody = eventBody("refund.updated", {
      id: "re_1",
      amount: 500,
      currency: "eur",
      metadata: { refund_row_id: "not-a-uuid" },
    });
    await ingestStripeWebhook(bad.deps, signed(badBody));
    expect(storedPayload(bad.rpc)["refs"]).not.toHaveProperty("refundRowId");

    const charge = build();
    const chargeBody = eventBody("charge.refunded", {
      id: "ch_1",
      amount_refunded: 1200,
      currency: "eur",
      payment_intent: "pi_1",
    });
    await ingestStripeWebhook(charge.deps, signed(chargeBody));
    expect(storedPayload(charge.rpc)).toMatchObject({
      kind: "charge.refunded",
      refundedTotalCents: 1200,
      currency: "EUR",
    });
  });
});

describe("resolveWebhookConfig", () => {
  const env =
    (values: Record<string, string>) =>
    (name: string): string | undefined =>
      values[name];
  const key = `rk_test_${"a".repeat(20)}`;
  const base = { [WebhookEnv.SecretKey]: key, [WebhookEnv.Secrets]: SECRET_A };

  it("derives livemode from the key and parses the secret list", () => {
    const config = resolveWebhookConfig(
      env({ ...base, [WebhookEnv.Secrets]: `${SECRET_A}, ${SECRET_B}` }),
    );
    expect(config).toEqual({
      secretKey: key,
      secrets: [SECRET_A, SECRET_B],
      expectedLivemode: false,
    });
  });

  it("fails closed on a missing secret, an unknown key, or an APP_ENV that disagrees", () => {
    expect(() => resolveWebhookConfig(env({ ...base, [WebhookEnv.Secrets]: "" }))).toThrow();
    expect(() =>
      resolveWebhookConfig(env({ ...base, [WebhookEnv.SecretKey]: "sk_test_x" })),
    ).toThrow();
    expect(() =>
      resolveWebhookConfig(env({ ...base, [WebhookEnv.AppEnv]: AppEnv.Live })),
    ).toThrow();
    expect(() => resolveWebhookConfig(env({ ...base, [WebhookEnv.AppEnv]: "staging" }))).toThrow();
    const matching = resolveWebhookConfig(env({ ...base, [WebhookEnv.AppEnv]: AppEnv.Test }));
    expect(matching.expectedLivemode).toBe(false);
  });
});
