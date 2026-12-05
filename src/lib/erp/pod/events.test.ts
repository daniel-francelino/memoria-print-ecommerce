import { describe, expect, it, vi } from "vitest";
import { Action } from "@/lib/shared/auth/actions";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { runPodEventReprocess } from "@/lib/erp/pod/events";
import {
  PodEventState,
  isPodEventReprocessable,
  podEventReprocessInput,
} from "@/lib/erp/pod/events-types";

const EVENT = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const input = { eventId: EVENT, attempts: 2, reason: "Gelato corrigiu o status" };

describe("pod event reprocess", () => {
  it("is denied without pod.send and never calls the database", async () => {
    const rpc = vi.fn();
    const requireAction = vi.fn(async () => null);
    const outcome = await runPodEventReprocess(
      { requireAction, rpc, expectedLivemode: () => false },
      input,
    );
    expect(outcome).toEqual({ denied: true });
    expect(requireAction).toHaveBeenCalledWith(Action.Pod.Send);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes the actor, reason, attempts seen and expected livemode", async () => {
    const rpc = vi.fn(async () => ({ state: "processed", reprocessed: true }));
    const outcome = await runPodEventReprocess(
      { requireAction: async () => ({ userId: "u1" }), rpc, expectedLivemode: () => true },
      input,
    );
    expect(outcome).toEqual({ denied: false, state: "processed" });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.PodEventReprocess, {
      p_event: EVENT,
      p_actor: "u1",
      p_reason: "Gelato corrigiu o status",
      p_attempts: 2,
      p_expected_livemode: true,
    });
  });

  it("propagates database errors such as a stale attempts counter", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("version_conflict");
    });
    await expect(
      runPodEventReprocess(
        { requireAction: async () => ({ userId: "u1" }), rpc, expectedLivemode: () => false },
        input,
      ),
    ).rejects.toThrow("version_conflict");
  });

  it("requires a reason of 3 to 300 characters", () => {
    expect(podEventReprocessInput.safeParse({ ...input, reason: " ab " }).success).toBe(false);
    expect(podEventReprocessInput.safeParse({ ...input, reason: "x".repeat(301) }).success).toBe(
      false,
    );
    expect(podEventReprocessInput.safeParse(input).success).toBe(true);
  });

  it("offers reprocessing only for received and failed events", () => {
    expect(isPodEventReprocessable(PodEventState.Failed)).toBe(true);
    expect(isPodEventReprocessable(PodEventState.Received)).toBe(true);
    expect(isPodEventReprocessable(PodEventState.Processed)).toBe(false);
    expect(isPodEventReprocessable(PodEventState.Ignored)).toBe(false);
  });
});
