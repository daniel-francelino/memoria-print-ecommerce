import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPodEventsHandler } from "@/lib/erp/pod/webhook/sweep";
import { PodWebhookEnv } from "@/lib/erp/pod/webhook/types";
import { logError } from "@/lib/shared/logger";
import type { JobContext, JobRpc } from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const EVENT_A = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a11";
const EVENT_B = "0b1f6a52-3c2e-4a77-9a3d-6f1d2f0c9a22";

const job: JobContext = {
  id: "job-1",
  kind: "pod.events",
  attempts: 1,
  signal: new AbortController().signal,
};
const live = (name: string) => (name === PodWebhookEnv.AppEnv ? "live" : undefined);

describe("pod events sweep", () => {
  it("processes every due event with the expected livemode", async () => {
    const rpc = vi.fn<JobRpc>(async (name) => {
      if (name === ServiceRpc.PodEventsDue) return [EVENT_A, EVENT_B];
      if (name === ServiceRpc.PodEventConfirmTarget) return { required: false };
      return { state: "processed" };
    });
    await createPodEventsHandler(live)(job, rpc);
    expect(rpc).toHaveBeenNthCalledWith(1, ServiceRpc.PodEventsDue, { p_limit: 20 });
    expect(rpc).toHaveBeenNthCalledWith(2, ServiceRpc.PodEventConfirmTarget, { p_event: EVENT_A });
    expect(rpc).toHaveBeenNthCalledWith(3, ServiceRpc.PodEventProcess, {
      p_event: EVENT_A,
      p_expected_livemode: true,
    });
    expect(rpc).toHaveBeenNthCalledWith(5, ServiceRpc.PodEventProcess, {
      p_event: EVENT_B,
      p_expected_livemode: true,
    });
    expect(rpc).toHaveBeenNthCalledWith(6, ServiceRpc.PodEventsAlertSweep, {
      p_failed_attempts: 5,
      p_stuck_hours: 72,
      p_limit: 50,
    });
  });

  it("keeps going when one event throws", async () => {
    const rpc = vi.fn<JobRpc>(async (name, args) => {
      if (name === ServiceRpc.PodEventsDue) return [EVENT_A, EVENT_B];
      if (args["p_event"] === EVENT_A) throw new Error("boom");
      if (name === ServiceRpc.PodEventConfirmTarget) return { required: false };
      return { state: "processed" };
    });
    await createPodEventsHandler(live)(job, rpc);
    expect(rpc).toHaveBeenCalledTimes(6);
    expect(logError).toHaveBeenCalled();
  });

  it("does not fail the sweep when the alert sweep throws", async () => {
    const rpc = vi.fn<JobRpc>(async (name) => {
      if (name === ServiceRpc.PodEventsDue) return [];
      throw new Error("boom");
    });
    await createPodEventsHandler(live)(job, rpc);
    expect(logError).toHaveBeenCalled();
  });

  it("fails without touching the database when APP_ENV is unrecognized", async () => {
    const rpc = vi.fn<JobRpc>();
    const env = (name: string) => (name === PodWebhookEnv.AppEnv ? "staging" : undefined);
    await expect(createPodEventsHandler(env)(job, rpc)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });
});
