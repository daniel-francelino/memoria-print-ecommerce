import { describe, expect, it, vi } from "vitest";
import {
  runPodCancel,
  runPodCancelRefund,
  runPodCancelReset,
  type PodCancelDeps,
} from "@/lib/erp/pod/cancel";
import { podCancelInput } from "@/lib/erp/pod/cancel-schemas";
import { PodCancelKind } from "@/lib/erp/pod/cancel-types";
import { PodResolutionCode, PodResolutionError } from "@/lib/erp/pod/quote-refresh";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodOrderStatus, type PodOrder } from "@/lib/shared/pod/types";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";

const POD_ID = "22222222-2222-4222-8222-222222222222";
const ACTOR = "33333333-3333-4333-8333-333333333333";
const REFERENCE = "MP-0001";
const EXTERNAL = "ext-1";

const orderWith = (status: PodOrderStatus): PodOrder => ({
  externalId: EXTERNAL,
  referenceId: REFERENCE,
  status,
  details: null,
});

const claim = (status: string) => ({
  status,
  pod_order_id: POD_ID,
  version: 5,
  external_id: EXTERNAL,
  provider: "gelato",
  reference_id: REFERENCE,
  replay: status === "resume",
});

type Call = { name: string; args: ServiceRpcArgs };

const harness = (options: {
  claimStatus?: string;
  cancel?: () => Promise<PodOrder>;
  get?: () => Promise<PodOrder>;
  recordFails?: boolean;
  recordRaises?: string;
  resolveFails?: boolean;
}) => {
  const calls: Call[] = [];
  const cancelOrder = vi.fn(options.cancel ?? (async () => orderWith(PodOrderStatus.Canceled)));
  const getOrder = vi.fn(options.get ?? (async () => orderWith(PodOrderStatus.Passed)));
  const provider: PodProvider = { ...createFakePodProvider(), cancelOrder, getOrder };
  const deps: PodCancelDeps = {
    actorId: ACTOR,
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === ServiceRpc.PodCancelRequest) return claim(options.claimStatus ?? "claimed");
      if (options.recordFails) throw new Error("db down");
      if (options.recordRaises) throw new Error(options.recordRaises);
      return { state: "x", version: 6, replay: false };
    },
    resolveProvider: async () => {
      if (options.resolveFails) throw new PodResolutionError(PodResolutionCode.NotConfigured);
      return provider;
    },
  };
  const named = (name: string) => calls.filter((call) => call.name === name);
  return { deps, calls, cancelOrder, getOrder, named };
};

const request = {
  podOrderId: POD_ID,
  version: 4,
  reason: "Cliente desistiu",
  confirmed: true,
} as const;

describe("runPodCancel", () => {
  it("cancels once at the provider and records canceled", async () => {
    const h = harness({});
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome).toEqual({ kind: PodCancelKind.Canceled, referenceId: REFERENCE });
    expect(h.cancelOrder).toHaveBeenCalledTimes(1);
    expect(h.cancelOrder).toHaveBeenCalledWith(EXTERNAL);
    expect(h.named(ServiceRpc.PodCancelRequest)[0]?.args).toEqual({
      p_pod_order: POD_ID,
      p_version: 4,
      p_actor: ACTOR,
      p_reason: "Cliente desistiu",
      p_confirmed: true,
    });
    expect(h.named(ServiceRpc.PodCancelRecord)[0]?.args).toMatchObject({
      p_pod_order: POD_ID,
      p_version: 5,
      p_outcome: "canceled",
      p_state: null,
    });
  });

  it("records refused with the provider state when the order is in production", async () => {
    const h = harness({ cancel: async () => orderWith(PodOrderStatus.Printed) });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Refused);
    expect(h.named(ServiceRpc.PodCancelRecord)[0]?.args).toMatchObject({
      p_outcome: "refused",
      p_state: "printed",
    });
  });

  it("reads the order after a definite provider refusal and records refused", async () => {
    const h = harness({
      cancel: async () => {
        throw new PodError(PodErrorCode.InvalidRequest, 409);
      },
      get: async () => orderWith(PodOrderStatus.Shipped),
    });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Refused);
    expect(h.cancelOrder).toHaveBeenCalledTimes(1);
    expect(h.named(ServiceRpc.PodCancelRecord)[0]?.args).toMatchObject({ p_state: "shipped" });
  });

  it("never assumes canceled when the provider does not answer", async () => {
    const h = harness({
      cancel: async () => {
        throw new PodError(PodErrorCode.Timeout);
      },
      get: async () => {
        throw new PodError(PodErrorCode.Timeout);
      },
    });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Unconfirmed);
    expect(h.named(ServiceRpc.PodCancelRecord)[0]?.args).toMatchObject({ p_outcome: "unknown" });
  });

  it("keeps the order unconfirmed when the provider still reports it as passed", async () => {
    const h = harness({ cancel: async () => orderWith(PodOrderStatus.Passed) });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Unconfirmed);
    expect(h.named(ServiceRpc.PodCancelRecord)[0]?.args).toMatchObject({ p_outcome: "unknown" });
  });

  it("only reads the provider when the cancel was already requested (double click)", async () => {
    const h = harness({
      claimStatus: "resume",
      get: async () => orderWith(PodOrderStatus.Canceled),
    });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Canceled);
    expect(h.cancelOrder).not.toHaveBeenCalled();
    expect(h.getOrder).toHaveBeenCalledTimes(1);
  });

  it("does nothing in the database when the provider is not configured", async () => {
    const h = harness({ resolveFails: true });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome).toEqual({
      kind: PodCancelKind.NotConfigured,
      code: PodResolutionCode.NotConfigured,
    });
    expect(h.calls).toEqual([]);
    expect(h.cancelOrder).not.toHaveBeenCalled();
  });

  it("reports unconfirmed when the result cannot be recorded", async () => {
    const h = harness({ recordFails: true });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Unconfirmed);
    expect(h.cancelOrder).toHaveBeenCalledTimes(1);
  });
});

describe("runPodCancel review cases", () => {
  it("is unconfirmed when the order moved on before the result was recorded", async () => {
    const h = harness({ recordRaises: "pod_state_invalid" });
    const outcome = await runPodCancel(h.deps, request);
    expect(outcome.kind).toBe(PodCancelKind.Unconfirmed);
  });

  it("reads canceled after a POST error and never reads refused for a passed order", async () => {
    const failing = async () => {
      throw new PodError(PodErrorCode.Timeout);
    };
    const canceled = harness({
      cancel: failing,
      get: async () => orderWith(PodOrderStatus.Canceled),
    });
    expect((await runPodCancel(canceled.deps, request)).kind).toBe(PodCancelKind.Canceled);
    const passed = harness({ cancel: failing, get: async () => orderWith(PodOrderStatus.Passed) });
    expect((await runPodCancel(passed.deps, request)).kind).toBe(PodCancelKind.Unconfirmed);
    expect(passed.named(ServiceRpc.PodCancelRecord)[0]?.args).toMatchObject({
      p_outcome: "unknown",
      p_state: null,
    });
  });

  it("a double click becomes a resume that does not POST again", async () => {
    const first = harness({});
    await runPodCancel(first.deps, request);
    const second = harness({
      claimStatus: "resume",
      get: async () => orderWith(PodOrderStatus.Canceled),
    });
    await runPodCancel(second.deps, request);
    expect(first.cancelOrder.mock.calls.length + second.cancelOrder.mock.calls.length).toBe(1);
  });
});

describe("runPodCancelReset", () => {
  it("records not_canceled with the human reason", async () => {
    const rpc = vi.fn(async () => ({ state: "accepted", version: 7, replay: false }));
    await runPodCancelReset(
      { rpc, actorId: ACTOR },
      { podOrderId: POD_ID, version: 6, reason: "Gelato não recebeu" },
    );
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.PodCancelRecord, {
      p_pod_order: POD_ID,
      p_version: 6,
      p_actor: ACTOR,
      p_outcome: "not_canceled",
      p_state: null,
      p_reason: "Gelato não recebeu",
    });
  });
});

describe("podCancelInput", () => {
  it("requires the human confirmation and a reason", () => {
    const base = { podOrderId: POD_ID, version: 1, reason: "Cliente desistiu" };
    expect(podCancelInput.safeParse({ ...base, confirmed: true }).success).toBe(true);
    expect(podCancelInput.safeParse({ ...base, confirmed: false }).success).toBe(false);
    expect(podCancelInput.safeParse({ ...base }).success).toBe(false);
    expect(podCancelInput.safeParse({ ...base, reason: "ab", confirmed: true }).success).toBe(
      false,
    );
  });
});

describe("runPodCancelRefund", () => {
  const target = {
    receivable_id: "44444444-4444-4444-8444-444444444444",
    original_payment_id: "55555555-5555-4555-8555-555555555555",
    amount_cents: 4800,
    currency: "EUR",
    reason: "Cancelamento na Gelato MP-0001",
    idempotency_key: `pod_cancel:${POD_ID}:1`,
    replay: false,
    other_receipts: 1,
  };

  it("asks the target first and refunds through the existing flow with integer cents", async () => {
    const refund = vi.fn(async () => ({ ok: true }));
    const rpc = vi.fn(async () => target);
    const done = await runPodCancelRefund(
      { rpc, refund, actorId: ACTOR },
      { podOrderId: POD_ID, override: false, reason: null },
    );
    expect(done.otherReceipts).toBe(1);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.PodCancelRefundTarget, {
      p_pod_order: POD_ID,
      p_actor: ACTOR,
      p_override: false,
      p_reason: null,
    });
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith({
      receivableId: target.receivable_id,
      originalPaymentId: target.original_payment_id,
      amountCents: 4800,
      reason: target.reason,
      idempotencyKey: `pod_cancel:${POD_ID}:1`,
    });
  });

  it("never refunds when the target is refused (cancel not confirmed)", async () => {
    const refund = vi.fn();
    const rpc = vi.fn(async () => {
      throw new Error("pod_cancel_refund_blocked");
    });
    await expect(
      runPodCancelRefund(
        { rpc, refund, actorId: ACTOR },
        { podOrderId: POD_ID, override: false, reason: null },
      ),
    ).rejects.toThrow("pod_cancel_refund_blocked");
    expect(refund).not.toHaveBeenCalled();
  });

  it("rejects a non-integer amount from the target", async () => {
    const refund = vi.fn();
    const rpc = vi.fn(async () => ({ ...target, amount_cents: 10.5 }));
    await expect(
      runPodCancelRefund(
        { rpc, refund, actorId: ACTOR },
        { podOrderId: POD_ID, override: true, reason: "Equipe conferiu" },
      ),
    ).rejects.toThrow();
    expect(refund).not.toHaveBeenCalled();
  });
});
