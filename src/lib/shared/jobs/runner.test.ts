import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JobDeferred,
  JobFailure,
  JobPermanentFailure,
  runJobs,
  type JobHandler,
  type JobRpc,
  type RunnerConfig,
} from "@/lib/shared/jobs/runner";
import { TICK_SECRET_HEADER, handleJobsTick, secretMatches } from "@/lib/shared/jobs/tick";

const config: RunnerConfig = {
  workerId: "tick:test",
  maxJobs: 5,
  budgetMs: 10_000,
  handlerTimeoutMs: 1_000,
  leaseSeconds: 60,
};

const row = (id: string, kind: string, attempts = 1) => ({
  id,
  kind,
  claim_token: `token-${id}`,
  attempts,
  payload: { secret: "do-not-log" },
});

type Script = { claims: unknown[][]; failState?: string; failError?: Error };

const scripted = (script: Script) => {
  const queue = [...script.claims];
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const rpc: JobRpc = async (name, args) => {
    calls.push({ name, args });
    if (name === "jobs_claim") return queue.shift() ?? [];
    if (name === "jobs_fail" && script.failError) throw script.failError;
    if (name === "jobs_fail") return script.failState ?? "failed";
    return null;
  };
  return { rpc, calls };
};

const run = (rpc: JobRpc, handlers: Record<string, JobHandler>, over: Partial<RunnerConfig> = {}) =>
  runJobs({ rpc, handlers, now: () => Date.now(), config: { ...config, ...over } });

let errors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  errors.mockRestore();
});

describe("runJobs", () => {
  it("claims one job with a lease and completes it with the claim token", async () => {
    const { rpc, calls } = scripted({ claims: [[row("a", "ok")]] });
    const handler = vi.fn(async () => undefined);
    const summary = await run(rpc, { ok: handler });
    expect(calls[0]).toEqual({
      name: "jobs_claim",
      args: { p_limit: 1, p_worker: "tick:test", p_lease: "60 seconds" },
    });
    expect(calls[1]).toEqual({ name: "jobs_complete", args: { p_id: "a", p_token: "token-a" } });
    expect(summary).toMatchObject({ claimed: 1, done: 1 });
    expect(handler).toHaveBeenCalledOnce();
  });

  it("releases a deferred job with its claim token instead of failing it", async () => {
    const { rpc, calls } = scripted({ claims: [[row("a", "ok")]] });
    const summary = await run(rpc, {
      ok: async (job) => {
        expect(job.claimToken).toBe("token-a");
        throw new JobDeferred(3600);
      },
    });
    expect(calls.map((call) => call.name)).toEqual(["jobs_claim", "jobs_defer", "jobs_claim"]);
    expect(calls[1]?.args).toEqual({ p_id: "a", p_token: "token-a", p_seconds: 3600 });
    expect(summary).toMatchObject({ claimed: 1, retried: 1, dead: 0 });
  });

  it("stops at maxJobs", async () => {
    const claims = [1, 2, 3, 4].map((n) => [row(String(n), "ok")]);
    const { rpc } = scripted({ claims });
    const summary = await run(rpc, { ok: async () => undefined }, { maxJobs: 2 });
    expect(summary.claimed).toBe(2);
  });

  it("stops when the queue is empty", async () => {
    const { rpc } = scripted({ claims: [] });
    expect(await run(rpc, {})).toMatchObject({ claimed: 0 });
  });

  it("stops when the time budget is exhausted", async () => {
    const { rpc } = scripted({ claims: [[row("a", "ok")]] });
    const summary = await runJobs({
      rpc,
      handlers: {},
      now: () => 1_000_000,
      config: { ...config, budgetMs: 0 },
    });
    expect(summary.claimed).toBe(0);
  });

  it("fails a throwing handler as retryable and leaves backoff to SQL", async () => {
    const { rpc, calls } = scripted({ claims: [[row("a", "boom", 2)]], failState: "failed" });
    const summary = await run(rpc, {
      boom: async () => {
        throw new Error("payload with secret do-not-log");
      },
    });
    const fail = calls.find((call) => call.name === "jobs_fail");
    expect(fail?.args).toMatchObject({
      p_id: "a",
      p_token: "token-a",
      p_error: JobFailure.Handler,
      p_retryable: true,
      p_base_seconds: 30,
      p_max_seconds: 3600,
    });
    expect(summary).toMatchObject({ retried: 1, dead: 0 });
    expect(JSON.stringify(errors.mock.calls)).not.toContain("do-not-log");
  });

  it("fails a permanent handler failure as non-retryable", async () => {
    const { rpc, calls } = scripted({ claims: [[row("a", "boom", 1)]], failState: "dead" });
    const summary = await run(rpc, {
      boom: async () => {
        throw new JobPermanentFailure();
      },
    });
    const fail = calls.find((call) => call.name === "jobs_fail");
    expect(fail?.args).toMatchObject({ p_error: JobFailure.Handler, p_retryable: false });
    expect(summary.dead).toBe(1);
  });

  it("counts a dead outcome reported by SQL", async () => {
    const { rpc } = scripted({ claims: [[row("a", "boom", 5)]], failState: "dead" });
    const summary = await run(rpc, {
      boom: async () => {
        throw new Error("x");
      },
    });
    expect(summary.dead).toBe(1);
  });

  it("fails an unknown kind without retry", async () => {
    const { rpc, calls } = scripted({ claims: [[row("a", "constructor")]], failState: "dead" });
    const summary = await run(rpc, {});
    const fail = calls.find((call) => call.name === "jobs_fail");
    expect(fail?.args).toMatchObject({ p_error: JobFailure.UnknownKind, p_retryable: false });
    expect(summary.dead).toBe(1);
  });

  it("times out a slow handler and fails it as retryable", async () => {
    vi.useFakeTimers();
    const { rpc, calls } = scripted({ claims: [[row("a", "slow")]] });
    const pending = run(rpc, { slow: () => new Promise<void>(() => undefined) });
    await vi.advanceTimersByTimeAsync(1_001);
    const summary = await pending;
    const fail = calls.find((call) => call.name === "jobs_fail");
    expect(fail?.args).toMatchObject({ p_error: JobFailure.Timeout, p_retryable: true });
    expect(summary.retried).toBe(1);
  });

  it("counts a lost lock when complete is rejected", async () => {
    const rpc: JobRpc = async (name) => {
      if (name === "jobs_claim") return [row("a", "ok")];
      throw new Error("job_lock_lost");
    };
    const summary = await run(rpc, { ok: async () => undefined }, { maxJobs: 1 });
    expect(summary).toMatchObject({ claimed: 1, done: 0, lockLost: 1 });
  });

  it("stops quietly when claim throws", async () => {
    const throwing: JobRpc = async () => {
      throw new Error("db down");
    };
    expect(await run(throwing, {})).toMatchObject({ claimed: 0 });
  });

  it("caps the handler timeout by the remaining budget", async () => {
    vi.useFakeTimers();
    const { rpc, calls } = scripted({ claims: [[row("a", "slow")]] });
    const pending = run(
      rpc,
      { slow: () => new Promise<void>(() => undefined) },
      {
        budgetMs: 1_500,
        handlerTimeoutMs: 60_000,
        maxJobs: 1,
      },
    );
    await vi.advanceTimersByTimeAsync(1_501);
    await pending;
    expect(calls.find((call) => call.name === "jobs_fail")?.args).toMatchObject({
      p_error: JobFailure.Timeout,
    });
  });

  it("does not claim when less than the minimum handler time remains", async () => {
    const { rpc, calls } = scripted({ claims: [[row("a", "ok")]] });
    await run(rpc, { ok: async () => undefined }, { budgetMs: 500 });
    expect(calls).toHaveLength(0);
  });

  it("stops quietly when claim fails or returns a malformed row", async () => {
    const broken: JobRpc = async () => [{ nothing: true }];
    expect(await run(broken, {})).toMatchObject({ claimed: 0 });
  });
});

describe("tick", () => {
  const secret = "s".repeat(40);
  const summary = { claimed: 0, done: 0, retried: 0, dead: 0, lockLost: 0 };
  const build = (headers: Record<string, string> = {}, method = "POST") =>
    new Request("https://example.test/api/jobs/tick", { method, headers });
  const deps = (run = vi.fn(async () => summary), value: string | undefined = secret) => ({
    readEnv: () => value,
    run,
  });

  it("runs with the correct secret", async () => {
    const run = vi.fn(async () => summary);
    const response = await handleJobsTick(build({ [TICK_SECRET_HEADER]: secret }), deps(run));
    expect(response.status).toBe(200);
    expect(run).toHaveBeenCalledWith({ maxJobs: 10, budgetMs: 20_000 });
  });

  it("rejects a wrong or missing secret with an empty 401", async () => {
    const run = vi.fn(async () => summary);
    for (const headers of [{}, { [TICK_SECRET_HEADER]: "x".repeat(40) }]) {
      const response = await handleJobsTick(build(headers), deps(run));
      expect(response.status).toBe(401);
      expect(await response.text()).toBe("");
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects when the server secret is missing or too short", async () => {
    const run = vi.fn(async () => summary);
    const response = await handleJobsTick(build({ [TICK_SECRET_HEADER]: "" }), deps(run, ""));
    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects a secret of 31 characters on the server side", async () => {
    const short = "s".repeat(31);
    const run = vi.fn(async () => summary);
    const response = await handleJobsTick(build({ [TICK_SECRET_HEADER]: short }), deps(run, short));
    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("answers 405 to other methods", async () => {
    const response = await handleJobsTick(build({}, "GET"), deps());
    expect(response.status).toBe(405);
  });

  it("answers 500 without detail when the run fails", async () => {
    const run = vi.fn(async () => {
      throw new Error("db password");
    });
    const response = await handleJobsTick(build({ [TICK_SECRET_HEADER]: secret }), deps(run));
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("");
  });

  it("compares secrets without length shortcuts", async () => {
    expect(await secretMatches("abc", "abc")).toBe(true);
    expect(await secretMatches("abc", "abcd")).toBe(false);
    expect(await secretMatches("abc", null)).toBe(false);
  });
});
