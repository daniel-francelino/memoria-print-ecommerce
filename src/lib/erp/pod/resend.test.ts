import { describe, expect, it, vi } from "vitest";
import { runPodResend, type PodResendAttempt, type PodResendDeps } from "@/lib/erp/pod/resend";
import { PodBlocker, PodSendOutcomeKind } from "@/lib/erp/pod/send-types";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const OLD_POD = "22222222-2222-4222-8222-222222222222";
const NEW_POD = "44444444-4444-4444-8444-444444444444";
const ACTOR = "33333333-3333-4333-8333-333333333333";
const OLD_REFERENCE = "MP-0001";
const NEW_REFERENCE = "MP-0001-R2";
const REASON = "Gelato nunca recebeu";

const failedAttempt: PodResendAttempt = {
  id: OLD_POD,
  provider: "gelato",
  referenceId: OLD_REFERENCE,
  state: "failed",
  version: 7,
  externalId: null,
  failedAt: "2027-01-20T10:00:00.000Z",
};

const NOW = new Date("2027-01-20T11:00:00.000Z");

const claimed = {
  status: "claimed",
  pod_order_id: NEW_POD,
  order_id: ORDER_ID,
  reference_id: NEW_REFERENCE,
  customer_reference: "MP-0001",
  provider: "gelato",
  currency: "EUR",
  shipment_method: "fake-standard",
  version: 2,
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
      item_reference: `${NEW_REFERENCE}-1`,
      product_uid: "fake-frame-30x40",
      quantity: 1,
      storage_key: "orders/a.png",
      mime: "image/png",
    },
  ],
};

type Call = { name: string; args: ServiceRpcArgs };

const harness = (options: {
  attempt?: PodResendAttempt | null;
  prepare?: unknown;
  provider?: PodProvider;
  resolveFails?: boolean;
  prepareError?: string;
  now?: Date;
}) => {
  const calls: Call[] = [];
  const provider = options.provider ?? createFakePodProvider({ searchFilterConfirmed: true });
  const deps: PodResendDeps = {
    actorId: ACTOR,
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === ServiceRpc.PodResendPrepare && options.prepareError) {
        throw new Error(options.prepareError);
      }
      if (name === ServiceRpc.PodResendPrepare) return options.prepare ?? claimed;
      return { status: "submitting", version: 3, replay: false };
    },
    signUrl: async () => "https://files.example/a.png",
    resolveProvider: async () => {
      if (options.resolveFails) throw new Error("not configured");
      return provider;
    },
    now: () => options.now ?? NOW,
    loadAttempt: async () => (options.attempt === undefined ? failedAttempt : options.attempt),
  };
  const prepares = () => calls.filter((call) => call.name === ServiceRpc.PodResendPrepare);
  return { deps, calls, prepares };
};

const request = { orderId: ORDER_ID, reason: REASON };

describe("runPodResend", () => {
  it("does not resend when the provider already has the previous reference", async () => {
    const provider = createFakePodProvider({ searchFilterConfirmed: true });
    const created = vi.fn();
    await provider.createOrder({
      referenceId: OLD_REFERENCE,
      customerReferenceId: OLD_REFERENCE,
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
          itemReferenceId: `${OLD_REFERENCE}-1`,
          productUid: "fake-frame-30x40",
          quantity: 1,
          files: [{ url: "https://files.example/a.png", type: "default" }],
        },
      ],
    });
    const spied: PodProvider = {
      ...provider,
      createOrder: async (input) => {
        created();
        return provider.createOrder(input);
      },
    };
    const h = harness({ provider: spied });
    const outcome = await runPodResend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ResendFound],
    });
    expect(h.calls).toHaveLength(0);
    expect(created).not.toHaveBeenCalled();
  });

  it("searches by the previous reference, then prepares and creates the -R2 attempt", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const searched = vi.fn();
    const provider: PodProvider = {
      ...base,
      findOrderByReference: async (reference) => {
        searched(reference);
        return base.findOrderByReference(reference);
      },
    };
    const h = harness({ provider });
    const outcome = await runPodResend(h.deps, request);
    expect(searched).toHaveBeenNthCalledWith(1, OLD_REFERENCE);
    expect(h.prepares()[0]?.args).toEqual({
      p_pod_order: OLD_POD,
      p_version: 7,
      p_actor: ACTOR,
      p_reason: REASON,
      p_confirmed: true,
      p_searched_reference: OLD_REFERENCE,
      p_search_outcome: "none",
      p_searched_at: NOW.toISOString(),
    });
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Sent,
      referenceId: NEW_REFERENCE,
      externalId: "fake-order-1",
    });
  });

  it("blocks without sending when the search fails", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      findOrderByReference: async () => {
        throw new PodError(PodErrorCode.Timeout);
      },
    };
    const h = harness({ provider });
    const outcome = await runPodResend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ResendSearchFailed],
    });
    expect(h.calls).toHaveLength(0);
  });

  it("blocks without sending when the search is inconclusive", async () => {
    const provider = createFakePodProvider({ failure: "search_filter_ignored" });
    const h = harness({ provider });
    const outcome = await runPodResend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ResendSearchFailed],
    });
    expect(h.calls).toHaveLength(0);
  });

  it("blocks without sending when the reference matches several orders", async () => {
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      findOrderByReference: async () => {
        throw new PodError(PodErrorCode.MultipleOrders, 200);
      },
    };
    const h = harness({ provider });
    const outcome = await runPodResend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ResendSplitOrders],
    });
    expect(h.calls.map((call) => call.name)).toEqual([ServiceRpc.PodSendSplitFlag]);
    expect(h.calls[0]?.args).toEqual({ p_pod_order: OLD_POD });
    expect(h.prepares()).toHaveLength(0);
  });

  it("blocks without sending when the provider cannot be resolved", async () => {
    const h = harness({ resolveFails: true });
    const outcome = await runPodResend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ResendSearchFailed],
    });
    expect(h.calls).toHaveLength(0);
  });

  it("relays a refund blocker from the database and creates nothing", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const h = harness({
      provider,
      prepare: { status: "blocked", blockers: [PodBlocker.RefundExists] },
    });
    const outcome = await runPodResend(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.RefundExists],
    });
    expect(created).not.toHaveBeenCalled();
  });

  it("answers in progress for a double click and creates nothing", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const sameSuperseded = harness({
      provider,
      prepare: { status: "in_progress", pod_order_id: NEW_POD, reference_id: NEW_REFERENCE },
    });
    expect(await runPodResend(sameSuperseded.deps, request)).toEqual({
      kind: PodSendOutcomeKind.InProgress,
      referenceId: NEW_REFERENCE,
    });
    const liveSuccessor = harness({
      provider,
      attempt: { ...failedAttempt, id: NEW_POD, referenceId: NEW_REFERENCE, state: "submitting" },
    });
    expect(await runPodResend(liveSuccessor.deps, request)).toEqual({
      kind: PodSendOutcomeKind.InProgress,
      referenceId: NEW_REFERENCE,
    });
    expect(liveSuccessor.calls).toHaveLength(0);
    expect(created).not.toHaveBeenCalled();
  });

  it("refuses canceled, shipped, known-to-provider and missing attempts", async () => {
    for (const attempt of [
      { ...failedAttempt, state: "canceled" },
      { ...failedAttempt, state: "shipped", externalId: "x" },
      { ...failedAttempt, externalId: "gelato-1" },
      null,
    ]) {
      const h = harness({ attempt });
      expect(await runPodResend(h.deps, request)).toEqual({
        kind: PodSendOutcomeKind.Blocked,
        blockers: [PodBlocker.ResendNotAllowed],
      });
      expect(h.calls).toHaveLength(0);
    }
  });

  it("waits 15 minutes after the failure before searching or resending", async () => {
    const h = harness({ now: new Date("2027-01-20T10:14:59.000Z") });
    expect(await runPodResend(h.deps, request)).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ResendTooSoon],
    });
    expect(h.calls).toHaveLength(0);
    const ok = harness({ now: new Date("2027-01-20T10:15:00.000Z") });
    expect((await runPodResend(ok.deps, request)).kind).toBe(PodSendOutcomeKind.Sent);
  });

  it("surfaces a stale version and never creates at the provider", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const h = harness({ provider, prepareError: "version_conflict" });
    await expect(runPodResend(h.deps, request)).rejects.toThrow("version_conflict");
    expect(created).not.toHaveBeenCalled();
  });

  it("creates nothing when the database rolls the resend back", async () => {
    const created = vi.fn();
    const base = createFakePodProvider({ searchFilterConfirmed: true });
    const provider: PodProvider = {
      ...base,
      createOrder: async (input) => {
        created();
        return base.createOrder(input);
      },
    };
    const h = harness({ provider, prepareError: "pod_resend_blocked" });
    await expect(runPodResend(h.deps, request)).rejects.toThrow("pod_resend_blocked");
    expect(created).not.toHaveBeenCalled();
    expect(h.prepares()).toHaveLength(1);
  });

  it("requires a reason before anything else", async () => {
    const h = harness({});
    expect(await runPodResend(h.deps, { orderId: ORDER_ID, reason: " a " })).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ManualReasonRequired],
    });
    expect(h.calls).toHaveLength(0);
  });
});
