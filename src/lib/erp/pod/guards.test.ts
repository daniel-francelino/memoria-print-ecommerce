import { Action } from "@/lib/shared/auth/actions";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireActionServer = vi.fn();

vi.mock("@/lib/shared/auth/server-guards", () => ({
  requireActionServer: (action: string) => requireActionServer(action),
}));

const { requireAllActions } = await import("@/lib/erp/pod/guards");

describe("requireAllActions", () => {
  beforeEach(() => requireActionServer.mockReset());

  it("returns the first caller when every action is allowed", async () => {
    requireActionServer.mockImplementation(async (action: string) => ({ userId: action }));
    const caller = await requireAllActions([Action.Pod.View, Action.Costs.View]);
    expect(caller).toEqual({ userId: Action.Pod.View });
    expect(requireActionServer).toHaveBeenCalledTimes(2);
  });

  it("returns null and stops when one action is denied", async () => {
    requireActionServer.mockImplementation(async (action: string) =>
      action === Action.Costs.View ? null : { userId: "u" },
    );
    expect(
      await requireAllActions([Action.Pod.View, Action.Costs.View, Action.Markets.View]),
    ).toBeNull();
    expect(requireActionServer).toHaveBeenCalledTimes(2);
  });

  it("returns null without a session", async () => {
    requireActionServer.mockResolvedValue(null);
    expect(await requireAllActions([Action.Pod.Link, Action.Costs.View])).toBeNull();
    expect(requireActionServer).toHaveBeenCalledTimes(1);
  });
});
