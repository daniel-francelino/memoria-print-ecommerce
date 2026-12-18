import { z } from "zod";
import type { JobHandler } from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const REVIEW_DISPATCH_JOB_KIND = "reviews.dispatch";
export const REVIEW_DISPATCH_LIMIT = 25;
export const REVIEW_DISPATCH_MAX_ROUNDS = 4;
export const REVIEW_DISPATCH_BUDGET_MS = 10_000;

const countSchema = z.number().int().nonnegative();

export const createReviewDispatchHandler =
  (now: () => number = Date.now): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const deadline = now() + REVIEW_DISPATCH_BUDGET_MS;
    for (let round = 0; round < REVIEW_DISPATCH_MAX_ROUNDS; round += 1) {
      const sent = countSchema.parse(
        await rpc(ServiceRpc.ReviewRequestDispatch, { p_limit: REVIEW_DISPATCH_LIMIT }),
      );
      if (sent < REVIEW_DISPATCH_LIMIT || now() >= deadline) return;
      job.signal.throwIfAborted();
    }
  };
