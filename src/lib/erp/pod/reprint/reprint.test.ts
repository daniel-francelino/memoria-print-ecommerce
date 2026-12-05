import { describe, expect, it } from "vitest";
import { podReprintInput } from "@/lib/erp/pod/reprint/schemas";
import { runPodReprint } from "@/lib/erp/pod/reprint/reprint";
import { PodReprintBearer, PodReprintReason } from "@/lib/erp/pod/reprint/types";
import type { PodSendDeps } from "@/lib/erp/pod/send";
import { PodBlocker, PodSendOutcomeKind } from "@/lib/erp/pod/send-types";
import { createFakePodProvider } from "@/lib/shared/pod/fake";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";

const POD = "22222222-2222-4222-8222-222222222222";
const NEW_POD = "44444444-4444-4444-8444-444444444444";
const ACTOR = "33333333-3333-4333-8333-333333333333";

const request = {
  podOrderId: POD,
  version: 5,
  reasonCode: PodReprintReason.ProductionDefect,
  bearer: PodReprintBearer.GelatoClaim,
  note: "  Moldura veio rachada  ",
};

const harness = (prepare: unknown) => {
  const calls: { name: string; args: ServiceRpcArgs }[] = [];
  const deps: PodSendDeps = {
    actorId: ACTOR,
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === ServiceRpc.PodReprintPrepare) return prepare;
      return { status: "submitting", version: 3, replay: false };
    },
    signUrl: async () => "https://files.example/a.png",
    resolveProvider: async () => createFakePodProvider(),
  };
  return { deps, calls };
};

describe("runPodReprint", () => {
  it("sends the decision, the cost bearer and the trimmed note to the prepare function", async () => {
    const h = harness({ status: "blocked", blockers: [PodBlocker.RefundExists] });
    const outcome = await runPodReprint(h.deps, request);
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.RefundExists],
    });
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0]).toEqual({
      name: ServiceRpc.PodReprintPrepare,
      args: {
        p_pod_order: POD,
        p_version: 5,
        p_actor: ACTOR,
        p_reason_code: "production_defect",
        p_cost_bearer: "gelato_claim",
        p_note: "Moldura veio rachada",
        p_confirmed: true,
      },
    });
  });

  it("blocks a short note without calling the database", async () => {
    const h = harness({ status: "blocked", blockers: [] });
    const outcome = await runPodReprint(h.deps, { ...request, note: " a " });
    expect(outcome).toEqual({
      kind: PodSendOutcomeKind.Blocked,
      blockers: [PodBlocker.ManualReasonRequired],
    });
    expect(h.calls).toHaveLength(0);
  });

  it("answers in progress on a double click without sending again", async () => {
    const h = harness({ status: "in_progress", pod_order_id: NEW_POD, reference_id: "MP-0001-R2" });
    const outcome = await runPodReprint(h.deps, request);
    expect(outcome).toEqual({ kind: PodSendOutcomeKind.InProgress, referenceId: "MP-0001-R2" });
    expect(h.calls).toHaveLength(1);
  });

  it("propagates a database refusal such as the reprint limit", async () => {
    const h = harness(null);
    h.deps.rpc = async () => {
      throw new Error("pod_reprint_limit_reached");
    };
    await expect(runPodReprint(h.deps, request)).rejects.toThrow("pod_reprint_limit_reached");
  });
});

describe("podReprintInput", () => {
  const valid = { ...request, confirmed: true as const };

  it("accepts a confirmed decision", () => {
    expect(podReprintInput.safeParse(valid).success).toBe(true);
  });

  it("requires confirmation, a known reason code and a known bearer", () => {
    expect(podReprintInput.safeParse({ ...valid, confirmed: false }).success).toBe(false);
    expect(podReprintInput.safeParse({ ...valid, reasonCode: "unknown" }).success).toBe(false);
    expect(podReprintInput.safeParse({ ...valid, bearer: "supplier" }).success).toBe(false);
    expect(podReprintInput.safeParse({ ...valid, note: "ab" }).success).toBe(false);
  });
});
