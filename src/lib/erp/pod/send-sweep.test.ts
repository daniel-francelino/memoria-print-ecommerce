import { beforeEach, describe, expect, it, vi } from "vitest";
import { logError } from "@/lib/shared/logger";
import { createPodResumeHandler, POD_UNSENT_ALERT_MINUTES } from "@/lib/erp/pod/send-sweep";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

const ORDER_A = "11111111-1111-4111-8111-111111111111";
const ORDER_B = "22222222-2222-4222-8222-222222222222";
const POD_ID = "33333333-3333-4333-8333-333333333333";
const ACTOR = "44444444-4444-4444-8444-444444444444";

const stuckItem = (orderId: string, ageMinutes: number, manual = false) => ({
  order_id: orderId,
  actor: ACTOR,
  manual,
  reason: manual ? "owner approved" : null,
  age_minutes: ageMinutes,
  last_error: "pod_create_called",
});

const resumeClaim = {
  status: "resume",
  create_called: true,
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
};

const job = () => ({
  id: "j",
  kind: "pod.resume",
  attempts: 1,
  signal: new AbortController().signal,
});

const unavailableProvider = async () => {
  throw new Error("no provider");
};

type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

const run = async (stuck: unknown[], claimFor: (orderId: string) => unknown) => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rpc: Rpc = async (name, args) => {
    calls.push({ name, args });
    if (name === "pod_send_stuck_list") return stuck;
    if (name === "pod_send_claim") return claimFor(String(args["p_order"]));
    if (name === "pod_send_record") return { status: "submitting", version: 4, replay: false };
    return 0;
  };
  await createPodResumeHandler(unavailableProvider)(job(), rpc as never);
  return calls;
};

describe("pod resume handler", () => {
  beforeEach(() => vi.mocked(logError).mockClear());

  it("claims each stuck item with its own actor, manual flag and reason, then notifies unsent orders", async () => {
    const calls = await run([stuckItem(ORDER_A, 10, true)], () => resumeClaim);
    const claim = calls.find((call) => call.name === "pod_send_claim");
    expect(claim?.args).toEqual({
      p_order: ORDER_A,
      p_actor: ACTOR,
      p_manual: true,
      p_reason: "owner approved",
    });
    expect(calls.at(-1)).toEqual({
      name: "pod_unsent_notify",
      args: { p_minutes: POD_UNSENT_ALERT_MINUTES, p_limit: 100 },
    });
  });

  it("logs reconciliation only for unconfirmed items at 60 minutes or more", async () => {
    await run([stuckItem(ORDER_A, 59)], () => resumeClaim);
    expect(logError).not.toHaveBeenCalled();
    await run([stuckItem(ORDER_A, 60)], () => resumeClaim);
    expect(logError).toHaveBeenCalledWith("pod_resume", "needs_reconciliation", "MP-0001");
  });

  it("keeps going after one item throws and still notifies", async () => {
    const calls = await run([stuckItem(ORDER_A, 70), stuckItem(ORDER_B, 70)], (orderId) => {
      if (orderId === ORDER_A) throw new Error("db down");
      return resumeClaim;
    });
    const claimed = calls.filter((call) => call.name === "pod_send_claim");
    expect(claimed.map((call) => call.args["p_order"])).toEqual([ORDER_A, ORDER_B]);
    expect(logError).toHaveBeenCalledWith("pod_resume", "resume_failed", ORDER_A, "Error");
    expect(calls.at(-1)?.name).toBe("pod_unsent_notify");
  });
});
