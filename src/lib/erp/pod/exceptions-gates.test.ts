import { beforeEach, describe, expect, it, vi } from "vitest";
import { Action } from "@/lib/shared/auth/actions";

const requireActionServer = vi.fn();
const serviceRpc = vi.fn();

vi.mock("@tanstack/react-start", () => {
  const chain = {
    validator: () => chain,
    handler: (fn: unknown) => fn,
  };
  return { createServerFn: () => chain };
});
vi.mock("@/lib/shared/auth/server-guards", () => ({
  requireActionServer: (action: string) => requireActionServer(action),
}));
vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));
vi.mock("@/lib/shared/supabase/service.server", () => ({
  ServiceRpc: {
    PodExceptionCostRecord: "pod_exception_cost_record",
    PodExceptionOpen: "pod_exception_open",
    PodExceptionNote: "pod_exception_note",
    PodExceptionResolve: "pod_exception_resolve",
  },
  ServiceRpcError: class ServiceRpcError extends Error {},
  serviceRpc: (...args: unknown[]) => serviceRpc(...args),
}));

const { recordPodExceptionCost, linkPodExceptionReprint, resolvePodException } =
  await import("@/lib/erp/pod/exceptions.functions");

type Handler = (input: { data: Record<string, unknown> }) => Promise<{ ok: boolean }>;

const run = (fn: object) => (fn as Handler)({ data: {} });

describe("pod exception write gates", () => {
  beforeEach(() => {
    requireActionServer.mockReset();
    serviceRpc.mockReset();
  });

  it("gates cost recording and reprint linking on Payments.Resolve only", async () => {
    requireActionServer.mockResolvedValue(null);
    await run(recordPodExceptionCost);
    await run(linkPodExceptionReprint);
    expect(requireActionServer.mock.calls).toEqual([
      [Action.Payments.Resolve],
      [Action.Payments.Resolve],
    ]);
    expect(serviceRpc).not.toHaveBeenCalled();
  });

  it("keeps the other exception writes on Pod.Send", async () => {
    requireActionServer.mockResolvedValue(null);
    await run(resolvePodException);
    expect(requireActionServer).toHaveBeenCalledWith(Action.Pod.Send);
  });
});
