import { logError } from "@/lib/shared/logger";
import { RUNNER_DEFAULTS, type RunSummary } from "@/lib/shared/jobs/runner";

export const TICK_SECRET_ENV = "JOBS_TICK_SECRET";
export const TICK_SECRET_HEADER = "x-jobs-tick-secret";
export const TICK_ALLOWED_METHOD = "POST";
export const TICK_MIN_SECRET_LENGTH = 32;

export const TickStatus = {
  Ok: 200,
  Unauthorized: 401,
  MethodNotAllowed: 405,
  ServerError: 500,
} as const;

export type TickDeps = {
  readEnv: (name: string) => string | undefined;
  run: (limits: { maxJobs: number; budgetMs: number }) => Promise<RunSummary>;
};

const LOG_TAG = "jobs_tick";

const encoder = new TextEncoder();

const digest = async (value: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));

export async function secretMatches(expected: string, received: string | null): Promise<boolean> {
  const [left, right] = await Promise.all([digest(expected), digest(received ?? "")]);
  let difference = received === null ? 1 : 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

const reply = (status: number, body?: unknown, headers?: Record<string, string>) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
  });

export async function handleJobsTick(request: Request, deps: TickDeps): Promise<Response> {
  if (request.method !== TICK_ALLOWED_METHOD) {
    return reply(TickStatus.MethodNotAllowed, undefined, { Allow: TICK_ALLOWED_METHOD });
  }
  const expected = deps.readEnv(TICK_SECRET_ENV) ?? "";
  if (expected.length < TICK_MIN_SECRET_LENGTH) {
    logError(LOG_TAG, "config_invalid");
    return reply(TickStatus.Unauthorized);
  }
  if (!(await secretMatches(expected, request.headers.get(TICK_SECRET_HEADER)))) {
    return reply(TickStatus.Unauthorized);
  }
  try {
    const summary = await deps.run({
      maxJobs: RUNNER_DEFAULTS.maxJobs,
      budgetMs: RUNNER_DEFAULTS.budgetMs,
    });
    return reply(TickStatus.Ok, summary);
  } catch {
    logError(LOG_TAG, "run_failed");
    return reply(TickStatus.ServerError);
  }
}
