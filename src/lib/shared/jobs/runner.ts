import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import { logError } from "@/lib/shared/logger";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

export type JobRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type JobContext = {
  id: string;
  kind: string;
  attempts: number;
  signal: AbortSignal;
  payload?: Record<string, unknown> | undefined;
  claimToken?: string;
  maxAttempts?: number | undefined;
};

export class JobDeferred extends Error {
  readonly seconds: number;

  constructor(seconds: number) {
    super("job_deferred");
    this.name = "JobDeferred";
    this.seconds = seconds;
  }
}

export class JobPermanentFailure extends Error {
  constructor() {
    super("job_permanent_failure");
    this.name = "JobPermanentFailure";
  }
}

export type JobHandler = (job: JobContext, rpc: JobRpc) => Promise<void>;

export type JobHandlers = Readonly<Record<string, JobHandler>>;

export const JobFailure = {
  Handler: "handler_error",
  Timeout: "handler_timeout",
  UnknownKind: "handler_unknown",
} as const;
export type JobFailure = ValueOf<typeof JobFailure>;

export const JobOutcome = {
  Done: "done",
  Retry: "retry",
  Dead: "dead",
  LockLost: "lock_lost",
} as const;
export type JobOutcome = ValueOf<typeof JobOutcome>;

export const RUNNER_DEFAULTS = {
  maxJobs: 10,
  budgetMs: 20_000,
  handlerTimeoutMs: 15_000,
  leaseSeconds: 120,
  backoffBaseSeconds: 30,
  backoffMaxSeconds: 3600,
  minHandlerMs: 1_000,
} as const;

export type RunnerConfig = {
  workerId: string;
  maxJobs: number;
  budgetMs: number;
  handlerTimeoutMs: number;
  leaseSeconds: number;
};

export type RunnerDeps = {
  rpc: JobRpc;
  handlers: JobHandlers;
  now: () => number;
  config: RunnerConfig;
};

export type RunSummary = {
  claimed: number;
  done: number;
  retried: number;
  dead: number;
  lockLost: number;
};

const LOG_TAG = "jobs_runner";

const claimedSchema = z.array(
  z.object({
    id: z.string().min(1),
    kind: z.string().min(1),
    claim_token: z.string().min(1),
    attempts: z.number().int().nonnegative(),
    payload: z.record(z.string(), z.unknown()).optional(),
    max_attempts: z.number().int().positive().optional(),
  }),
);

const failStateSchema = z.string();

class HandlerTimeout extends Error {}

const withTimeout = async (
  work: Promise<void>,
  ms: number,
  controller: AbortController,
): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new HandlerTimeout());
    }, ms);
  });
  try {
    await Promise.race([work, expiry]);
  } finally {
    clearTimeout(timer);
  }
};

const failureOf = (error: unknown): JobFailure =>
  error instanceof HandlerTimeout ? JobFailure.Timeout : JobFailure.Handler;

async function settle(
  deps: RunnerDeps,
  job: { id: string; token: string },
  failure: JobFailure | null,
  retryable: boolean,
): Promise<JobOutcome> {
  try {
    if (failure === null) {
      await deps.rpc(ServiceRpc.JobsComplete, { p_id: job.id, p_token: job.token });
      return JobOutcome.Done;
    }
    const state = failStateSchema.parse(
      await deps.rpc(ServiceRpc.JobsFail, {
        p_id: job.id,
        p_token: job.token,
        p_error: failure,
        p_retryable: retryable,
        p_base_seconds: RUNNER_DEFAULTS.backoffBaseSeconds,
        p_max_seconds: RUNNER_DEFAULTS.backoffMaxSeconds,
      }),
    );
    return state === "dead" ? JobOutcome.Dead : JobOutcome.Retry;
  } catch {
    logError(LOG_TAG, JobOutcome.LockLost, job.id);
    return JobOutcome.LockLost;
  }
}

async function defer(
  deps: RunnerDeps,
  job: { id: string; token: string },
  seconds: number,
): Promise<JobOutcome> {
  try {
    await deps.rpc(ServiceRpc.JobsDefer, { p_id: job.id, p_token: job.token, p_seconds: seconds });
    return JobOutcome.Retry;
  } catch {
    logError(LOG_TAG, JobOutcome.LockLost, job.id);
    return JobOutcome.LockLost;
  }
}

async function execute(
  deps: RunnerDeps,
  job: Omit<JobContext, "signal"> & { token: string },
  timeoutMs: number,
): Promise<JobOutcome> {
  const handler = Object.hasOwn(deps.handlers, job.kind) ? deps.handlers[job.kind] : undefined;
  if (!handler) {
    logError(LOG_TAG, JobFailure.UnknownKind, job.kind);
    return settle(deps, job, JobFailure.UnknownKind, false);
  }
  try {
    const controller = new AbortController();
    await withTimeout(
      handler(
        {
          id: job.id,
          kind: job.kind,
          attempts: job.attempts,
          signal: controller.signal,
          payload: job.payload,
          claimToken: job.token,
          maxAttempts: job.maxAttempts,
        },
        deps.rpc,
      ),
      timeoutMs,
      controller,
    );
  } catch (error) {
    if (error instanceof JobDeferred) return defer(deps, job, error.seconds);
    const failure = failureOf(error);
    logError(LOG_TAG, failure, job.kind);
    return settle(deps, job, failure, !(error instanceof JobPermanentFailure));
  }
  return settle(deps, job, null, true);
}

export async function runJobs(deps: RunnerDeps): Promise<RunSummary> {
  const summary: RunSummary = { claimed: 0, done: 0, retried: 0, dead: 0, lockLost: 0 };
  const deadline = deps.now() + deps.config.budgetMs;
  for (
    let index = 0;
    index < deps.config.maxJobs && deadline - deps.now() >= RUNNER_DEFAULTS.minHandlerMs;
    index += 1
  ) {
    let claimed: z.infer<typeof claimedSchema>;
    try {
      claimed = claimedSchema.parse(
        await deps.rpc(ServiceRpc.JobsClaim, {
          p_limit: 1,
          p_worker: deps.config.workerId,
          p_lease: `${deps.config.leaseSeconds} seconds`,
        }),
      );
    } catch {
      logError(LOG_TAG, "claim_failed");
      break;
    }
    const job = claimed[0];
    if (!job) break;
    summary.claimed += 1;
    const outcome = await execute(
      deps,
      {
        id: job.id,
        kind: job.kind,
        attempts: job.attempts,
        token: job.claim_token,
        payload: job.payload,
        maxAttempts: job.max_attempts,
      },
      Math.min(deps.config.handlerTimeoutMs, Math.max(deadline - deps.now(), 1)),
    );
    if (outcome === JobOutcome.Done) summary.done += 1;
    else if (outcome === JobOutcome.Retry) summary.retried += 1;
    else if (outcome === JobOutcome.Dead) summary.dead += 1;
    else summary.lockLost += 1;
  }
  return summary;
}
