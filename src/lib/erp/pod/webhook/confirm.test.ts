import { beforeEach, describe, expect, it, vi } from "vitest";
import { confirmPodEvent } from "@/lib/erp/pod/webhook/confirm";
import { PodConfirmOutcome, type PodWebhookRpc } from "@/lib/erp/pod/webhook/types";
import { logError } from "@/lib/shared/logger";
import { createFakePodProvider, FakeFailure } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodOrderStatus } from "@/lib/shared/pod/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const EVENT = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const REFERENCE = "MP-2027-0001";

async function seeded(options: Parameters<typeof createFakePodProvider>[0] = {}) {
  const provider = createFakePodProvider();
  const created = await provider.createOrder({
    referenceId: REFERENCE,
    customerReferenceId: "cust-1",
    currency: "EUR",
    shipmentMethodUid: "fake-standard",
    recipient: {
      name: "A B",
      email: "a@example.test",
      country: "PT",
      postalCode: "1000-001",
      city: "Lisboa",
      addressLine1: "Rua 1",
    },
    items: [
      {
        itemReferenceId: "item-1",
        productUid: "fake-poster-50x70",
        quantity: 1,
        files: [{ type: "default", url: "https://files.example.test/a.png" }],
      },
    ],
  });
  if (created.kind !== "created") throw new Error("fixture");
  const externalId = created.order.externalId;
  const wrapped: PodProvider = options.failure
    ? { ...createFakePodProvider(options), getOrder: createFakePodProvider(options).getOrder }
    : provider;
  return { provider: wrapped, externalId };
}

const rpcFor = (target: unknown) =>
  vi.fn<PodWebhookRpc>(async (name) =>
    name === ServiceRpc.PodEventConfirmTarget ? target : { confirmed: true },
  );

const confirmCalls = (rpc: ReturnType<typeof rpcFor>) =>
  rpc.mock.calls.filter(([name]) => name === ServiceRpc.PodEventConfirm);

describe("confirmPodEvent", () => {
  it("does nothing for events without a side-effect claim", async () => {
    const rpc = rpcFor({ required: false });
    const outcome = await confirmPodEvent({ rpc, resolveProvider: () => null }, EVENT);
    expect(outcome).toBe(PodConfirmOutcome.NotRequired);
    expect(confirmCalls(rpc)).toHaveLength(0);
  });

  it("records the provider state read by the stored external id", async () => {
    const { provider, externalId } = await seeded();
    const rpc = rpcFor({ required: true, external_id: externalId, reference_id: REFERENCE });
    const outcome = await confirmPodEvent({ rpc, resolveProvider: () => provider }, EVENT);
    expect(outcome).toBe(PodConfirmOutcome.Confirmed);
    expect(confirmCalls(rpc)[0]?.[1]).toEqual({
      p_event: EVENT,
      p_external_id: externalId,
      p_provider_state: PodOrderStatus.Created,
    });
  });

  it("records the real state when the event claims more than the provider reports", async () => {
    const { provider, externalId } = await seeded();
    const rpc = rpcFor({ required: true, external_id: externalId, reference_id: REFERENCE });
    await confirmPodEvent({ rpc, resolveProvider: () => provider }, EVENT);
    expect(confirmCalls(rpc)[0]?.[1]).toMatchObject({ p_provider_state: "created" });
  });

  it("skips the provider call when a fresh confirmation already exists", async () => {
    const getOrder = vi.fn();
    const { provider, externalId } = await seeded();
    const rpc = rpcFor({
      required: true,
      external_id: externalId,
      reference_id: REFERENCE,
      fresh: true,
    });
    const outcome = await confirmPodEvent(
      { rpc, resolveProvider: () => ({ ...provider, getOrder }) },
      EVENT,
    );
    expect(outcome).toBe(PodConfirmOutcome.Fresh);
    expect(getOrder).not.toHaveBeenCalled();
    expect(confirmCalls(rpc)).toHaveLength(0);
  });

  it("does not confirm when the provider is not configured", async () => {
    const rpc = rpcFor({ required: true, external_id: "x", reference_id: REFERENCE });
    const outcome = await confirmPodEvent({ rpc, resolveProvider: () => null }, EVENT);
    expect(outcome).toBe(PodConfirmOutcome.NotConfigured);
    expect(confirmCalls(rpc)).toHaveLength(0);
  });

  it("does not confirm when no attempt is known", async () => {
    const rpc = rpcFor({ required: true });
    const outcome = await confirmPodEvent({ rpc, resolveProvider: () => null }, EVENT);
    expect(outcome).toBe(PodConfirmOutcome.NoOrder);
    expect(confirmCalls(rpc)).toHaveLength(0);
  });

  it("does not confirm when the provider reference differs", async () => {
    const { provider, externalId } = await seeded();
    const rpc = rpcFor({ required: true, external_id: externalId, reference_id: "OTHER" });
    const outcome = await confirmPodEvent({ rpc, resolveProvider: () => provider }, EVENT);
    expect(outcome).toBe(PodConfirmOutcome.Mismatch);
    expect(confirmCalls(rpc)).toHaveLength(0);
  });

  it("does not confirm on a provider error or an unknown status, without leaking details", async () => {
    const { provider, externalId } = await seeded();
    const failing = {
      ...provider,
      getOrder: createFakePodProvider({ failure: FakeFailure.Timeout }).getOrder,
    };
    const rpc = rpcFor({ required: true, external_id: externalId, reference_id: REFERENCE });
    expect(await confirmPodEvent({ rpc, resolveProvider: () => failing }, EVENT)).toBe(
      PodConfirmOutcome.Failed,
    );
    const odd: PodProvider = {
      ...provider,
      getOrder: async (id) => ({
        externalId: id,
        referenceId: REFERENCE,
        status: PodOrderStatus.Unknown,
        details: { address: "secret street" },
      }),
    };
    expect(await confirmPodEvent({ rpc, resolveProvider: () => odd }, EVENT)).toBe(
      PodConfirmOutcome.UnknownStatus,
    );
    expect(confirmCalls(rpc)).toHaveLength(0);
    expect(JSON.stringify(vi.mocked(logError).mock.calls)).not.toContain("secret street");
  });

  it("gives up on a slow provider after the timeout and records nothing", async () => {
    const { provider, externalId } = await seeded();
    const slow: PodProvider = { ...provider, getOrder: () => new Promise(() => undefined) };
    const rpc = rpcFor({ required: true, external_id: externalId, reference_id: REFERENCE });
    const outcome = await confirmPodEvent(
      { rpc, resolveProvider: () => slow, timeoutMs: 5 },
      EVENT,
    );
    expect(outcome).toBe(PodConfirmOutcome.TimedOut);
    expect(confirmCalls(rpc)).toHaveLength(0);
  });

  it("never throws when the database fails", async () => {
    const rpc = vi.fn<PodWebhookRpc>(async () => {
      throw new Error("db down");
    });
    expect(await confirmPodEvent({ rpc, resolveProvider: () => null }, EVENT)).toBe(
      PodConfirmOutcome.Failed,
    );
  });
});
