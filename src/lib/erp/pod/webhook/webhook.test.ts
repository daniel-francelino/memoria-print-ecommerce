import { beforeEach, describe, expect, it, vi } from "vitest";
import { WEBHOOK_MAX_BODY_BYTES } from "@/lib/erp/payments/gateway/webhook/ingest";
import { handleGelatoWebhook } from "@/lib/erp/pod/webhook/handler";
import { normalizeGelatoEvent } from "@/lib/erp/pod/webhook/normalize";
import {
  POD_WEBHOOK_SECRET_HEADER,
  PodEventState,
  PodWebhookEnv,
  type PodWebhookRpc,
} from "@/lib/erp/pod/webhook/types";
import {
  PodWebhookConfigIssue,
  createSharedSecretVerifier,
  resolvePodWebhookConfig,
} from "@/lib/erp/pod/webhook/verifier";
import { logError } from "@/lib/shared/logger";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const SECRET = "gelato-test-secret-0123456789abcdef";
const EVENT_UUID = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const env: Record<string, string> = { [PodWebhookEnv.Secret]: SECRET };

const eventBody = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: "evt-1",
    event: "order_status_updated",
    orderId: "gel-1",
    orderReferenceId: "MP-2027-0001",
    fulfillmentStatus: "printed",
    created: "2027-01-24T10:00:00Z",
    ...extra,
  });

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("https://example.test/api/webhooks/gelato", {
    method: "POST",
    body,
    headers: { [POD_WEBHOOK_SECRET_HEADER]: SECRET, ...headers },
  });

function setup(values: Record<string, string> = env, ingest: unknown = undefined) {
  const rpc = vi.fn<PodWebhookRpc>(async (name) => {
    if (name === ServiceRpc.PodEventIngest) {
      return ingest ?? { event_id: EVENT_UUID, state: PodEventState.Received, duplicate: false };
    }
    if (name === ServiceRpc.PodEventConfirmTarget) return { required: false };
    return { state: PodEventState.Processed, event_id: EVENT_UUID };
  });
  return { rpc, deps: { readEnv: (name: string) => values[name], rpc } };
}

describe("shared secret verifier", () => {
  const verify = (header: string | null, secret = SECRET) =>
    createSharedSecretVerifier(secret).verify({
      rawBody: "",
      headers: new Headers(header === null ? {} : { [POD_WEBHOOK_SECRET_HEADER]: header }),
    });

  it("accepts only the exact secret", async () => {
    expect(await verify(SECRET)).toBe(true);
    expect(await verify(`${SECRET}x`)).toBe(false);
    expect(await verify("")).toBe(false);
    expect(await verify(null)).toBe(false);
  });

  it("rejects everything when no secret is configured", async () => {
    expect(await verify("", "")).toBe(false);
    expect(await verify("anything", "")).toBe(false);
  });
});

describe("resolvePodWebhookConfig", () => {
  const read = (values: Record<string, string>) => (name: string) => values[name];

  it("fails closed without a secret", () => {
    expect(resolvePodWebhookConfig(read({}), false)).toEqual({
      ok: false,
      issue: PodWebhookConfigIssue.SecretMissing,
    });
  });

  it("rejects a secret shorter than 32 characters", () => {
    const weak = { [PodWebhookEnv.Secret]: "x".repeat(31) };
    expect(resolvePodWebhookConfig(read(weak), false)).toEqual({
      ok: false,
      issue: PodWebhookConfigIssue.SecretWeak,
    });
    expect(
      resolvePodWebhookConfig(read({ [PodWebhookEnv.Secret]: "x".repeat(32) }), false),
    ).toMatchObject({
      ok: true,
    });
  });

  it("rejects a secret reused from the jobs tick or Stripe webhooks", () => {
    const reused = { ok: false, issue: PodWebhookConfigIssue.SecretReused };
    const tick = { ...env, JOBS_TICK_SECRET: SECRET };
    const stripe = { ...env, STRIPE_WEBHOOK_SECRET: SECRET };
    const stripeList = { ...env, STRIPE_WEBHOOK_SECRETS: `whsec_other, ${SECRET}` };
    expect(resolvePodWebhookConfig(read(tick), false)).toEqual(reused);
    expect(resolvePodWebhookConfig(read(stripe), false)).toEqual(reused);
    expect(resolvePodWebhookConfig(read(stripeList), false)).toEqual(reused);
    expect(logError).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(vi.mocked(logError).mock.calls)).not.toContain(SECRET);
  });

  it("maps APP_ENV to the expected livemode", () => {
    const live = { ...env, [PodWebhookEnv.AppEnv]: "live" };
    const test = { ...env, [PodWebhookEnv.AppEnv]: "test" };
    expect(resolvePodWebhookConfig(read(live), true)).toMatchObject({
      ok: true,
      expectedLivemode: true,
    });
    expect(resolvePodWebhookConfig(read(test), true)).toMatchObject({
      ok: true,
      expectedLivemode: false,
    });
  });

  it("rejects an unknown or missing APP_ENV in production", () => {
    expect(
      resolvePodWebhookConfig(read({ ...env, [PodWebhookEnv.AppEnv]: "staging" }), false),
    ).toEqual({ ok: false, issue: PodWebhookConfigIssue.UnknownAppEnv });
    expect(resolvePodWebhookConfig(read(env), true)).toEqual({
      ok: false,
      issue: PodWebhookConfigIssue.AppEnvRequired,
    });
    expect(resolvePodWebhookConfig(read(env), false)).toMatchObject({
      ok: true,
      expectedLivemode: false,
    });
  });
});

describe("normalizeGelatoEvent", () => {
  it("keeps only the minimized fields and no address or e-mail", async () => {
    const body = eventBody({
      trackingCode: "T1",
      trackingUrl: "https://track.example/T1",
      shipmentMethodName: "dhl",
      shipTo: { name: "Ana", email: "ana@example.com", addressLine1: "Rua 1" },
    });
    const event = await normalizeGelatoEvent(body, false);
    expect(event).toEqual({
      eventId: "evt-1",
      type: "order_status_updated",
      livemode: false,
      orderReference: "MP-2027-0001",
      externalId: "gel-1",
      status: "printed",
      tracking: { carrier: "dhl", code: "T1", url: "https://track.example/T1" },
      occurredAt: "2027-01-24T10:00:00Z",
      envUnverified: true,
    });
    expect(JSON.stringify(event)).not.toContain("ana@example.com");
  });

  it("builds a deterministic fallback key when the provider sends no event id", async () => {
    const body = eventBody({ id: undefined });
    const first = await normalizeGelatoEvent(body, false);
    const second = await normalizeGelatoEvent(body, false);
    expect(first?.eventId).toMatch(/^h:[0-9a-f]{64}$/);
    expect(first?.eventId).toBe(second?.eventId);
    const other = await normalizeGelatoEvent(
      eventBody({ id: undefined, fulfillmentStatus: "shipped" }),
      false,
    );
    expect(other?.eventId).not.toBe(first?.eventId);
  });

  it("includes the event type and the order reference in the fallback key", async () => {
    const base = await normalizeGelatoEvent(eventBody({ id: undefined }), false);
    const otherType = await normalizeGelatoEvent(eventBody({ id: undefined, event: "x" }), false);
    const otherRef = await normalizeGelatoEvent(
      eventBody({ id: undefined, orderReferenceId: "MP-2027-0002" }),
      false,
    );
    expect(new Set([base?.eventId, otherType?.eventId, otherRef?.eventId]).size).toBe(3);
  });

  it("does not flag the environment as unverified when the provider sends livemode", async () => {
    const event = await normalizeGelatoEvent(eventBody({ livemode: true }), false);
    expect(event?.livemode).toBe(true);
    expect(event?.envUnverified).toBeUndefined();
  });

  it("truncates over-limit fields instead of rejecting the event", async () => {
    const long = "x".repeat(500);
    const event = await normalizeGelatoEvent(
      eventBody({
        id: long,
        orderId: long,
        orderReferenceId: long,
        fulfillmentStatus: long,
        trackingCode: long,
        trackingUrl: `https://track.example/${long}${long}`,
      }),
      false,
    );
    expect(event?.eventId).toHaveLength(200);
    expect(event?.externalId).toHaveLength(200);
    expect(event?.orderReference).toHaveLength(64);
    expect(event?.status).toHaveLength(60);
    expect(event?.tracking?.code).toHaveLength(120);
    expect(event?.tracking?.url).toHaveLength(500);
  });

  it("stores a valid JSON of the wrong shape as an invalid_shape event, and rejects only non-JSON", async () => {
    const wrong = await normalizeGelatoEvent("{}", false);
    const again = await normalizeGelatoEvent("{}", false);
    expect(wrong).toMatchObject({ type: "invalid_shape", livemode: false, envUnverified: true });
    expect(wrong?.eventId).toBe(again?.eventId);
    expect(await normalizeGelatoEvent("[1]", false)).toMatchObject({ type: "invalid_shape" });
    expect(await normalizeGelatoEvent("not json", false)).toBeNull();
  });
});

describe("handleGelatoWebhook", () => {
  it("answers 401 and touches nothing when the secret is not configured", async () => {
    const { rpc, deps } = setup({});
    const response = await handleGelatoWebhook(post(eventBody()), deps);
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 401 and stores nothing when the secret header is wrong or missing", async () => {
    const { rpc, deps } = setup();
    const wrong = await handleGelatoWebhook(
      post(eventBody(), { [POD_WEBHOOK_SECRET_HEADER]: "no" }),
      deps,
    );
    const missing = await handleGelatoWebhook(
      new Request("https://example.test/api/webhooks/gelato", {
        method: "POST",
        body: eventBody(),
      }),
      deps,
    );
    expect(wrong.status).toBe(401);
    expect(missing.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("treats a verifier that throws as unverified", async () => {
    const { rpc, deps } = setup();
    const response = await handleGelatoWebhook(post(eventBody()), {
      ...deps,
      createVerifier: () => ({
        verify: async () => {
          throw new Error("boom");
        },
      }),
    });
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 401 when APP_ENV is unrecognized", async () => {
    const { rpc, deps } = setup({ ...env, [PodWebhookEnv.AppEnv]: "staging" });
    expect((await handleGelatoWebhook(post(eventBody()), deps)).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects other methods and oversized bodies before verifying", async () => {
    const { rpc, deps } = setup();
    const get = await handleGelatoWebhook(new Request("https://example.test/x"), deps);
    const big = await handleGelatoWebhook(
      post("{}", { "content-length": String(WEBHOOK_MAX_BODY_BYTES + 1) }),
      deps,
    );
    const streamed = await handleGelatoWebhook(post("x".repeat(WEBHOOK_MAX_BODY_BYTES + 1)), deps);
    expect(get.status).toBe(405);
    expect(big.status).toBe(413);
    expect(streamed.status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("stores the minimized event, then processes it with the expected livemode", async () => {
    const { rpc, deps } = setup({ ...env, [PodWebhookEnv.AppEnv]: "test" });
    const response = await handleGelatoWebhook(
      post(eventBody({ shipTo: { email: "ana@example.com" } })),
      deps,
    );
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenNthCalledWith(1, ServiceRpc.PodEventIngest, {
      p_provider: "gelato",
      p_event_id: "evt-1",
      p_type: "order_status_updated",
      p_livemode: false,
      p_payload: {
        externalId: "gel-1",
        orderReference: "MP-2027-0001",
        status: "printed",
        occurredAt: "2027-01-24T10:00:00Z",
        envUnverified: true,
      },
    });
    expect(rpc).toHaveBeenNthCalledWith(3, ServiceRpc.PodEventProcess, {
      p_event: EVENT_UUID,
      p_expected_livemode: false,
    });
  });

  it("passes a mismatched environment to the processor, which ignores it", async () => {
    const { rpc, deps } = setup({ ...env, [PodWebhookEnv.AppEnv]: "live" });
    const response = await handleGelatoWebhook(post(eventBody({ livemode: false })), deps);
    expect(response.status).toBe(200);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_livemode: false });
    expect(rpc.mock.calls[2]?.[1]).toMatchObject({ p_expected_livemode: true });
  });

  it("answers 2xx without processing a duplicate that was already handled", async () => {
    for (const state of [PodEventState.Processed, PodEventState.Ignored]) {
      const { rpc, deps } = setup(env, { event_id: EVENT_UUID, state, duplicate: true });
      expect((await handleGelatoWebhook(post(eventBody()), deps)).status).toBe(200);
      expect(rpc).toHaveBeenCalledTimes(1);
    }
  });

  it("reprocesses a duplicate that is still failed", async () => {
    const { rpc, deps } = setup(env, {
      event_id: EVENT_UUID,
      state: PodEventState.Failed,
      duplicate: true,
    });
    expect((await handleGelatoWebhook(post(eventBody()), deps)).status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("answers 2xx for an unknown status and for an ignored out-of-order event", async () => {
    const rpc = vi.fn<PodWebhookRpc>(async (name) =>
      name === ServiceRpc.PodEventIngest
        ? { event_id: EVENT_UUID, state: PodEventState.Received, duplicate: false }
        : { state: PodEventState.Ignored, reason: "unknown_status" },
    );
    const deps = { readEnv: (name: string) => env[name], rpc };
    const response = await handleGelatoWebhook(
      post(eventBody({ fulfillmentStatus: "weird" })),
      deps,
    );
    expect(response.status).toBe(200);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_payload: { status: "weird" } });
  });

  it("answers 5xx only when the inbox write fails", async () => {
    const { deps } = setup();
    const failing = vi.fn<PodWebhookRpc>(async () => {
      throw new Error("db down");
    });
    expect((await handleGelatoWebhook(post(eventBody()), { ...deps, rpc: failing })).status).toBe(
      500,
    );
    const malformed = vi.fn<PodWebhookRpc>(async () => ({ nope: true }));
    expect((await handleGelatoWebhook(post(eventBody()), { ...deps, rpc: malformed })).status).toBe(
      500,
    );
  });

  it("answers 2xx when processing throws or reports failed", async () => {
    const { deps } = setup();
    const throwing = vi.fn<PodWebhookRpc>(async (name) => {
      if (name === ServiceRpc.PodEventIngest) {
        return { event_id: EVENT_UUID, state: PodEventState.Received, duplicate: false };
      }
      throw new Error("apply failed");
    });
    const failed = vi.fn<PodWebhookRpc>(async (name) =>
      name === ServiceRpc.PodEventIngest
        ? { event_id: EVENT_UUID, state: PodEventState.Received, duplicate: false }
        : { state: PodEventState.Failed },
    );
    expect((await handleGelatoWebhook(post(eventBody()), { ...deps, rpc: throwing })).status).toBe(
      200,
    );
    expect((await handleGelatoWebhook(post(eventBody()), { ...deps, rpc: failed })).status).toBe(
      200,
    );
  });

  it("answers 400 only for a non-JSON body, storing nothing", async () => {
    const { rpc, deps } = setup();
    expect((await handleGelatoWebhook(post("not json"), deps)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 2xx and stores an authenticated body of the wrong shape", async () => {
    const { rpc, deps } = setup();
    expect((await handleGelatoWebhook(post('{"event":5}'), deps)).status).toBe(200);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_type: "invalid_shape" });
  });
});
