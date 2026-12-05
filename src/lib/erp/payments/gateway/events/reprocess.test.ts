import { describe, expect, it } from "vitest";
import {
  EVENT_NOT_FOUND_MESSAGE,
  EVENT_PROCESS_FAILED_MESSAGE,
  reprocessGatewayEvent,
  type ReprocessDeps,
} from "@/lib/erp/payments/gateway/events/reprocess";
import { GatewayEventState } from "@/lib/shared/payments/records";
import { ServiceRpc, type ServiceRpcName } from "@/lib/shared/supabase/service.server";

const EVENT = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";

type Call = { name: ServiceRpcName; args: Record<string, unknown> };

function setup(state: GatewayEventState | null, answer: unknown | Error = { state: "processed" }) {
  const calls: Call[] = [];
  const deps: ReprocessDeps = {
    readState: async () => state,
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (answer instanceof Error) throw answer;
      return answer;
    },
    expectedLivemode: false,
  };
  return { deps, calls };
}

describe("reprocessGatewayEvent", () => {
  it("does not call the server for an unknown event", async () => {
    const { deps, calls } = setup(null);
    const result = await reprocessGatewayEvent(deps, EVENT);
    expect(result).toMatchObject({
      ok: false,
      code: "not_found",
      message: EVENT_NOT_FOUND_MESSAGE,
    });
    expect(calls).toHaveLength(0);
  });

  it.each([GatewayEventState.Processed, GatewayEventState.Ignored])(
    "changes nothing for an event already %s",
    async (state) => {
      const { deps, calls } = setup(state);
      const result = await reprocessGatewayEvent(deps, EVENT);
      expect(result).toEqual({ ok: true, state, changed: false });
      expect(calls).toHaveLength(0);
    },
  );

  it("processes a failed event with the expected livemode", async () => {
    const { deps, calls } = setup(GatewayEventState.Failed);
    const result = await reprocessGatewayEvent(deps, EVENT);
    expect(result).toEqual({ ok: true, state: "processed", changed: true });
    expect(calls).toEqual([
      {
        name: ServiceRpc.GatewayEventProcess,
        args: { p_event: EVENT, p_expected_livemode: false },
      },
    ]);
  });

  it("reports an event that fails again as not changed", async () => {
    const { deps } = setup(GatewayEventState.Failed, { state: "failed" });
    const result = await reprocessGatewayEvent(deps, EVENT);
    expect(result).toEqual({ ok: true, state: "failed", changed: false });
  });

  it("answers with a safe message when the server call throws", async () => {
    const { deps } = setup(GatewayEventState.Received, new Error("secret internal detail"));
    const result = await reprocessGatewayEvent(deps, EVENT);
    expect(result).toMatchObject({ ok: false, message: EVENT_PROCESS_FAILED_MESSAGE });
  });

  it("answers with a safe message when the server reply is malformed", async () => {
    const { deps } = setup(GatewayEventState.Received, { state: "bogus" });
    const result = await reprocessGatewayEvent(deps, EVENT);
    expect(result).toMatchObject({ ok: false, message: EVENT_PROCESS_FAILED_MESSAGE });
  });
});
