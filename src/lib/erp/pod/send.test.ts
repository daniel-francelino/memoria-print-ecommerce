import { describe, expect, it, vi } from "vitest";
import { PodResolutionCode, PodResolutionError } from "@/lib/erp/pod/quote-refresh";
import { runPodSend, type PodSendDeps } from "@/lib/erp/pod/send";
import { PodSendFailureKey, PodSendOutcomeKind } from "@/lib/erp/pod/send-types";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { FakeFailure, createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodOrderStatus, type PodCreateOrderResult } from "@/lib/shared/pod/types";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const POD_ID = "22222222-2222-4222-8222-222222222222";
const ACTOR = "33333333-3333-4333-8333-333333333333";
const REFERENCE = "MP-0001";
const SIGNED = "https://files.example/a.png";

const claimPayload = (status: string, createCalled = true) => ({
  status,
  create_called: createCalled,
  pod_order_id: POD_ID,
  order_id: ORDER_ID,
  reference_id: REFERENCE,
  customer_reference: REFERENCE,
  provider: "gelato",
  currency: "EUR",
  shipment_method: "fake-standard",
  version: 3,
  ship_to: {
    name: "Ana Silva",
    email: "ana@example.com",
    line1: "Rua 1",
    city: "Lisboa",
    postalCode: "1000-001",
    country: "PT",
  },
  items: [
    {
      item_reference: `${REFERENCE}-1`,
      product_uid: "fake-frame-30x40",
      quantity: 2,
      storage_key: "orders/a.png",
      mime: "image/png",
    },
  ],
});

type Call = { name: string; args: ServiceRpcArgs };

const harness = (options: {
  claim: unknown;
  provider?: PodProvider;
  signed?: string | null;
  recordFails?: boolean;
  recordStatus?: (outcome: unknown) => { status: string; late?: boolean };
}) => {
  const calls: Call[] = [];
  let version = 3;
  const provider = options.provider ?? createFakePodProvider({ searchFilterConfirmed: true });
  const deps: PodSendDeps = {
    actorId: ACTOR,
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === ServiceRpc.PodSendClaim) return options.claim;
      if (options.recordFails) throw new Error("db down");
      version += 1;
      const extra = options.recordStatus?.(args["p_outcome"]) ?? { status: "submitting" };
      return { version, replay: false, ...extra };
    },
    signUrl: async () => (options.signed === undefined ? SIGNED : options.signed),
    resolveProvider: async () => provider,
  };
  const records = () => calls.filter((call) => call.name === ServiceRpc.PodSendRecord);
  return { deps, calls, records };
};

const request = { orderId: ORDER_ID, manual: false, reason: null };

const sampleInput = {
  referenceId: REFERENCE,
  customerReferenceId: REFERENCE,
  currency: "EUR",
  shipmentMethodUid: "fake-standard",
  recipient: {
    name: "A B",
    email: "a@b.c",
    country: "PT",
    postalCode: "1000-001",
    city: "Lisboa",
    addressLine1: "Rua 1",
  },
  items: [
    {
      itemReferenceId: `${REFERENCE}-1`,
      productUid: "fake-frame-30x40",
      quantity: 1,
      files: [{ url: SIGNED, type: "default" }],
    },
  ],
};

describe("runPodSend", () => {
  it("creates once at the provider and records the external id", async () => {
    const h = harness({ claim: claimPayload("claimed") });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Sent,
      referenceId: REFERENCE,
      externalId: "fake-order-1",
    });
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["calling", "submitted"]);
    expect(h.records()[1]?.args).toMatchObject({
      p_pod_order: POD_ID,
      p_version: 4,
      p_outcome: "submitted",
      p_state: "submitted",
      p_external_id: "fake-order-1",
    });
    expect(h.calls[0]?.args).toEqual({
      p_order: ORDER_ID,
      p_actor: ACTOR,
      p_manual: false,
      p_reason: null,
    });
  });

  it("sends signed files, never storage keys, to the provider", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created(input);
        return base.createOrder(input);
      },
    };
    await runPodSend(harness({ claim: claimPayload("claimed"), provider }).deps, request);
    const input = created.mock.calls[0]?.[0];
    expect(input.items[0].files).toEqual([{ url: SIGNED, type: "default" }]);
    expect(input.referenceId).toBe(REFERENCE);
    expect(input.recipient.addressLine1).toBe("Rua 1");
  });

  it("resolves an ambiguous outcome by reference before recording", async () => {
    const provider = createFakePodProvider({
      failure: FakeFailure.CreateLostResponse,
      searchFilterConfirmed: true,
    });
    const h = harness({ claim: claimPayload("claimed"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Sent);
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["calling", "submitted"]);
    expect(h.records()[1]?.args).toMatchObject({
      p_outcome: "submitted",
      p_external_id: "fake-order-1",
    });
  });

  it("keeps the attempt submitting when the provider cannot be asked", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (): Promise<PodCreateOrderResult> => ({
        kind: "unknown_outcome",
        referenceId: REFERENCE,
        reason: PodErrorCode.Timeout,
      }),
      findOrderByReference: async () => {
        throw new PodError(PodErrorCode.Timeout);
      },
    };
    const h = harness({ claim: claimPayload("claimed"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["calling", "unknown"]);
  });

  it("does not resend and stays unknown when the reference is not found yet", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (): Promise<PodCreateOrderResult> => {
        created();
        return { kind: "unknown_outcome", referenceId: REFERENCE, reason: PodErrorCode.Network };
      },
    };
    const h = harness({ claim: claimPayload("claimed"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(created).toHaveBeenCalledTimes(1);
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["calling", "unknown"]);
  });

  it("on resume finds the order by reference and never creates", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    await base.createOrder(sampleInput);
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const h = harness({ claim: claimPayload("resume"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Sent);
    expect(created).not.toHaveBeenCalled();
  });

  it("on resume with nothing at the provider records a miss, never failed on its own", async () => {
    const h = harness({ claim: claimPayload("resume") });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({ kind: PodSendOutcomeKind.Unconfirmed, referenceId: REFERENCE });
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["miss"]);
  });

  it("on resume with an inconclusive search never records a miss and stays unknown", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ failure: "search_filter_ignored" });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const h = harness({
      claim: claimPayload("resume"),
      provider,
      recordStatus: () => ({ status: "failed" }),
    });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({ kind: PodSendOutcomeKind.Unconfirmed, referenceId: REFERENCE });
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["unknown"]);
    expect(created).not.toHaveBeenCalled();
  });

  it("on resume with split orders stays unknown and creates nothing", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
      findOrderByReference: async () => {
        throw new PodError(PodErrorCode.MultipleOrders, 200);
      },
    };
    const h = harness({ claim: claimPayload("resume"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(created).not.toHaveBeenCalled();
    const flags = h.calls.filter((call) => call.name === ServiceRpc.PodSendSplitFlag);
    expect(flags).toHaveLength(1);
    expect(flags[0]?.args).toEqual({ p_pod_order: POD_ID });
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["unknown"]);
  });

  it("still ends unknown when flagging the split orders fails", async () => {
    const base = createFakePodProvider({ failure: FakeFailure.MultipleOrders });
    const h = harness({ claim: claimPayload("resume"), provider: base });
    const rpc = h.deps.rpc;
    h.deps.rpc = async (name, args) => {
      if (name === ServiceRpc.PodSendSplitFlag) throw new Error("db down");
      return rpc(name, args);
    };
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
  });

  it("validates the input before the write-ahead and does not burn the attempt as failed", async () => {
    const createOrder = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = { ...base, createOrder };
    const h = harness({ claim: { ...claimPayload("claimed"), reference_id: "bad ref" }, provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Failed,
      referenceId: "bad ref",
      errorKey: PodSendFailureKey.InputInvalid,
      retryable: true,
    });
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["retry"]);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("treats a duplicate-reference conflict on create as unknown, never failed", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({
      failure: FakeFailure.CreateConflict,
      searchFilterConfirmed: true,
    });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const h = harness({ claim: claimPayload("claimed"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Sent);
    expect(created).toHaveBeenCalledTimes(1);
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["calling", "submitted"]);
  });

  it("records a found order with an unverified status as submitted, never as in production", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      findOrderByReference: async () => ({
        kind: "found",
        order: {
          externalId: "x-2",
          referenceId: REFERENCE,
          status: PodOrderStatus.Draft,
          details: null,
        },
      }),
    };
    const h = harness({ claim: claimPayload("resume"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Sent);
    expect(h.records()[0]?.args).toMatchObject({ p_outcome: "submitted", p_state: "submitted" });
  });

  it("surfaces failed only when the database decides the misses are final", async () => {
    const h = harness({
      claim: claimPayload("resume"),
      recordStatus: () => ({ status: "failed" }),
    });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Failed,
      referenceId: REFERENCE,
      errorKey: PodSendFailureKey.NotFoundAtProvider,
    });
  });

  it("create times out, provider has nothing, search lags: the resume does not end failed", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (): Promise<PodCreateOrderResult> => ({
        kind: "unknown_outcome",
        referenceId: REFERENCE,
        reason: PodErrorCode.Timeout,
      }),
    };
    const first = harness({ claim: claimPayload("claimed"), provider });
    expect((await runPodSend(first.deps, request)).kind).toBe(PodSendOutcomeKind.Unconfirmed);
    const resumed = harness({ claim: claimPayload("resume"), provider });
    const outcome = await runPodSend(resumed.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(resumed.records().map((call) => call.args["p_outcome"])).toEqual(["miss"]);
  });

  it("on resume after a retry (provider never called) creates instead of searching", async () => {
    const h = harness({ claim: claimPayload("resume", false) });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Sent);
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["calling", "submitted"]);
  });

  it("does not report sent when the attempt was already failed (late create)", async () => {
    const h = harness({
      claim: claimPayload("claimed"),
      recordStatus: (outcome) =>
        outcome === "submitted" ? { status: "failed", late: true } : { status: "submitting" },
    });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
  });

  it("records a canceled provider order as failed instead of submitted", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      findOrderByReference: async () => ({
        kind: "found",
        order: {
          externalId: "x-1",
          referenceId: REFERENCE,
          status: PodOrderStatus.Canceled,
          details: null,
        },
      }),
    };
    const h = harness({ claim: claimPayload("resume"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toMatchObject({
      kind: PodSendOutcomeKind.Failed,
      errorKey: "pod_provider_canceled",
    });
  });

  it("does nothing on a duplicate click while a lease is live", async () => {
    const provider = createFakePodProvider({ searchFilterConfirmed: true });
    const createOrder = vi.spyOn(provider, "createOrder");
    const h = harness({
      claim: { status: "in_progress", pod_order_id: POD_ID, reference_id: REFERENCE },
      provider,
    });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({ kind: PodSendOutcomeKind.InProgress, referenceId: REFERENCE });
    expect(createOrder).not.toHaveBeenCalled();
    expect(h.records()).toHaveLength(0);
  });

  it("does not call the provider when the gate blocks", async () => {
    const provider = createFakePodProvider({ searchFilterConfirmed: true });
    const createOrder = vi.spyOn(provider, "createOrder");
    const h = harness({
      claim: { status: "blocked", blockers: ["no_payment", "address_incomplete"] },
      provider,
    });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: ["no_payment", "address_incomplete"],
    });
    expect(createOrder).not.toHaveBeenCalled();
    expect(h.records()).toHaveLength(0);
  });

  it("refuses a manual send without a reason before touching the database", async () => {
    const h = harness({ claim: claimPayload("claimed") });
    const outcome = await runPodSend(h.deps, { orderId: ORDER_ID, manual: true, reason: " a " });
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: ["manual_reason_required"],
    });
    expect(h.calls).toHaveLength(0);
  });

  it("passes manual and the reason only when the human asked for it", async () => {
    const h = harness({ claim: claimPayload("claimed") });
    await runPodSend(h.deps, { orderId: ORDER_ID, manual: true, reason: " país em pausa " });
    expect(h.calls[0]?.args).toMatchObject({ p_manual: true, p_reason: "país em pausa" });
    const auto = harness({ claim: claimPayload("claimed") });
    await runPodSend(auto.deps, { orderId: ORDER_ID, manual: false, reason: "ignored" });
    expect(auto.calls[0]?.args).toMatchObject({ p_manual: false, p_reason: null });
  });

  it("releases the attempt for retry on provider auth errors", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async () => {
        throw new PodError(PodErrorCode.Auth, 401);
      },
    };
    const h = harness({ claim: claimPayload("claimed"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Failed,
      referenceId: REFERENCE,
      errorKey: "pod_provider_auth",
      retryable: true,
    });
    expect(h.records()[1]?.args).toMatchObject({
      p_outcome: "retry",
      p_error: "pod_provider_auth",
    });
  });

  it("treats an unexpected throw from create as ambiguous, not as failure", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async () => {
        throw new Error("boom with customer@example.com");
      },
    };
    const h = harness({ claim: claimPayload("claimed"), provider });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(JSON.stringify(h.calls)).not.toContain("customer@example.com");
  });

  it("fails without calling the provider when a file cannot be signed", async () => {
    const provider = createFakePodProvider({ searchFilterConfirmed: true });
    const createOrder = vi.spyOn(provider, "createOrder");
    const h = harness({ claim: claimPayload("claimed"), provider, signed: null });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toMatchObject({
      kind: PodSendOutcomeKind.Failed,
      errorKey: "pod_file_unavailable",
    });
    expect(createOrder).not.toHaveBeenCalled();
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["retry"]);
  });

  it("fails safely when the provider is not configured", async () => {
    const h = harness({ claim: claimPayload("claimed") });
    h.deps.resolveProvider = async () => {
      throw new PodResolutionError(PodResolutionCode.NotConfigured);
    };
    const outcome = await runPodSend(h.deps, request);
    expect(outcome).toMatchObject({
      kind: PodSendOutcomeKind.Failed,
      errorKey: "pod_provider_not_configured",
    });
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["retry"]);
  });

  it("keeps a possibly-created attempt unknown when the provider cannot be resolved on resume", async () => {
    const h = harness({ claim: claimPayload("resume") });
    h.deps.resolveProvider = async () => {
      throw new PodResolutionError(PodResolutionCode.Inactive);
    };
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(h.records().map((call) => call.args["p_outcome"])).toEqual(["unknown"]);
  });

  it("does not call the provider when the write-ahead record fails", async () => {
    const provider = createFakePodProvider({ searchFilterConfirmed: true });
    const createOrder = vi.spyOn(provider, "createOrder");
    const h = harness({ claim: claimPayload("claimed"), provider, recordFails: true });
    const outcome = await runPodSend(h.deps, request);
    expect(outcome.kind).toBe(PodSendOutcomeKind.Unconfirmed);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("rejects a malformed claim", async () => {
    const h = harness({ claim: { status: "claimed" } });
    await expect(runPodSend(h.deps, request)).rejects.toThrow();
  });
});
