import { describe, expect, it, vi } from "vitest";
import { JobDeferred } from "@/lib/shared/jobs/runner";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodOrderStatus, type PodOrder } from "@/lib/shared/pod/types";
import {
  POD_SUBMIT_BLOCKED_DEFER_SECONDS,
  POD_SUBMIT_DISABLED_DEFER_SECONDS,
  createPodSubmitHandler,
} from "@/lib/erp/pod/submit";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

const ORDER = "11111111-1111-4111-8111-111111111111";
const POD_ID = "33333333-3333-4333-8333-333333333333";
const ACTOR = "44444444-4444-4444-8444-444444444444";

const claimed = (status: "claimed" | "resume", createCalled = false) => ({
  status,
  create_called: createCalled,
  pod_order_id: POD_ID,
  reference_id: "MP-0001",
  customer_reference: "MP-0001",
  provider: "gelato",
  currency: "EUR",
  shipment_method: "std",
  version: 3,
  ship_to: {
    name: "Ana",
    email: "ana@example.com",
    line1: "Rua 1",
    city: "Lisboa",
    postalCode: "1000-001",
    country: "PT",
  },
  items: [
    {
      item_reference: "MP-0001-1",
      product_uid: "uid",
      quantity: 1,
      storage_key: "a.png",
      mime: "image/png",
    },
  ],
});

type Call = { name: string; args: Record<string, unknown> };

const job = (payload: Record<string, unknown> = { order_id: ORDER }) => ({
  id: "j",
  kind: "pod.submit",
  attempts: 1,
  payload,
  signal: new AbortController().signal,
});

const order: PodOrder = {
  externalId: "ext-1",
  referenceId: "MP-0001",
  status: PodOrderStatus.Passed,
  details: null,
};

type Create = PodProvider["createOrder"];
type Find = PodProvider["findOrderByReference"];

const providerOf = (overrides: { createOrder?: Create; findOrderByReference?: Find } = {}) => ({
  createOrder: vi.fn<Create>(overrides.createOrder ?? (async () => ({ kind: "created", order }))),
  findOrderByReference: vi.fn<Find>(
    overrides.findOrderByReference ?? (async () => ({ kind: "none_confirmed" })),
  ),
});

const run = async (options: {
  enabled?: boolean;
  claim?: unknown;
  provider?: ReturnType<typeof providerOf>;
  payload?: Record<string, unknown>;
}) => {
  const calls: Call[] = [];
  const provider = options.provider ?? providerOf();
  const rpc = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name === "pod_submit_context") return { enabled: options.enabled ?? true, actor: ACTOR };
    if (name === "pod_send_claim") return options.claim;
    if (name === "pod_send_record") return { status: "submitting", version: 4, replay: false };
    return true;
  };
  const handler = createPodSubmitHandler({
    resolveProvider: async () => provider as never,
    signUrl: async () => "https://signed.example/a.png",
  });
  let error: unknown = null;
  try {
    await handler(job(options.payload), rpc as never);
  } catch (caught) {
    error = caught;
  }
  return { calls, error, provider };
};

const names = (calls: Call[]) => calls.map((call) => call.name);

describe("pod.submit handler", () => {
  it("waits without touching the gate while the flag is off", async () => {
    const { calls, error } = await run({ enabled: false });
    expect(error).toBeInstanceOf(JobDeferred);
    expect((error as JobDeferred).seconds).toBe(POD_SUBMIT_DISABLED_DEFER_SECONDS);
    expect(names(calls)).toEqual(["pod_submit_context"]);
  });

  it("claims automatically (manual false) and creates the order once", async () => {
    const { calls, error, provider } = await run({ claim: claimed("claimed") });
    expect(error).toBeNull();
    const claim = calls.find((call) => call.name === "pod_send_claim");
    expect(claim?.args).toEqual({
      p_order: ORDER,
      p_actor: ACTOR,
      p_manual: false,
      p_reason: null,
    });
    expect(provider.createOrder).toHaveBeenCalledTimes(1);
    expect(names(calls)).not.toContain("pod_submit_blocked_record");
  });

  it("records the blockers and waits when the gate blocks", async () => {
    const { calls, error, provider } = await run({
      claim: { status: "blocked", blockers: ["market_paused", "art_not_approved"] },
    });
    expect(error).toBeInstanceOf(JobDeferred);
    expect((error as JobDeferred).seconds).toBe(POD_SUBMIT_BLOCKED_DEFER_SECONDS);
    expect(provider.createOrder).not.toHaveBeenCalled();
    expect(calls.find((call) => call.name === "pod_submit_blocked_record")?.args).toEqual({
      p_order: ORDER,
      p_blockers: ["market_paused", "art_not_approved"],
    });
  });

  it("finishes quietly when the order was already sent", async () => {
    const { calls, error } = await run({
      claim: { status: "blocked", blockers: ["already_sent"] },
    });
    expect(error).toBeNull();
    expect(names(calls)).not.toContain("pod_submit_blocked_record");
  });

  it("looks the order up by reference after an unknown outcome and never creates twice", async () => {
    const provider = providerOf({
      findOrderByReference: async () => ({ kind: "found", order }),
    });
    const { error } = await run({ claim: claimed("resume", true), provider });
    expect(error).toBeNull();
    expect(provider.findOrderByReference).toHaveBeenCalledWith("MP-0001");
    expect(provider.createOrder).not.toHaveBeenCalled();
  });

  it("defers (no attempt used) when the provider cannot confirm, and does not create twice", async () => {
    const provider = providerOf({
      createOrder: async () => {
        throw new Error("timeout");
      },
    });
    const { error } = await run({ claim: claimed("claimed"), provider });
    expect(error).toBeInstanceOf(JobDeferred);
    expect(provider.createOrder).toHaveBeenCalledTimes(1);
  });

  it("throws on a retryable failure so the runner backs off", async () => {
    const provider = providerOf({
      createOrder: async () => {
        throw new PodError(PodErrorCode.Auth, 401);
      },
    });
    const { error } = await run({ claim: claimed("claimed"), provider });
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(JobDeferred);
  });

  it("ends the job on a terminal provider rejection without re-running", async () => {
    const provider = providerOf({
      createOrder: async () => {
        throw new PodError(PodErrorCode.InvalidRequest, 400);
      },
    });
    const { calls, error } = await run({ claim: claimed("claimed"), provider });
    expect(error).toBeNull();
    expect(calls.filter((call) => call.name === "pod_send_claim")).toHaveLength(1);
    expect(
      calls.filter((call) => call.name === "pod_send_record").map((call) => call.args["p_outcome"]),
    ).toEqual(["calling", "failed"]);
  });

  it.each(["order_not_found", "order_not_open"])(
    "finishes on the final blocker %s",
    async (code) => {
      const { error } = await run({ claim: { status: "blocked", blockers: [code] } });
      expect(error).toBeNull();
    },
  );

  it("waits when another worker holds the attempt", async () => {
    const { error } = await run({
      claim: { status: "in_progress", pod_order_id: POD_ID, reference_id: "MP-0001" },
    });
    expect(error).toBeInstanceOf(JobDeferred);
  });

  it("rejects a payload without an order id", async () => {
    const { calls, error } = await run({ payload: {} });
    expect(error).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("runs the same job twice for one order without a second create", async () => {
    const provider = providerOf();
    const first = await run({ claim: claimed("claimed"), provider });
    const second = await run({
      claim: { status: "blocked", blockers: ["already_sent"] },
      provider,
    });
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(provider.createOrder).toHaveBeenCalledTimes(1);
  });
});
