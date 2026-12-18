import { describe, expect, it, vi } from "vitest";
import {
  createReviewDispatchHandler,
  REVIEW_DISPATCH_LIMIT,
  REVIEW_DISPATCH_MAX_ROUNDS,
} from "@/lib/erp/payments/gateway/jobs/review-dispatch";
import { createGatewayHandlers } from "@/lib/erp/payments/gateway/jobs/handlers";
import { createFakePaymentGateway } from "@/lib/shared/payments/fake";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

const job = (signal = new AbortController().signal) => ({
  id: "j",
  kind: "reviews.dispatch",
  attempts: 1,
  signal,
});

describe("reviews.dispatch handler", () => {
  it("calls the dispatch function once when fewer than the limit were sent", async () => {
    const rpc = vi.fn(async () => 3);
    await createReviewDispatchHandler()(job(), rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ReviewRequestDispatch, {
      p_limit: REVIEW_DISPATCH_LIMIT,
    });
  });

  it("keeps draining full batches but stops at the round cap", async () => {
    const rpc = vi.fn(async () => REVIEW_DISPATCH_LIMIT);
    await createReviewDispatchHandler()(job(), rpc);
    expect(rpc).toHaveBeenCalledTimes(REVIEW_DISPATCH_MAX_ROUNDS);
  });

  it("stops when the time budget is spent", async () => {
    const times = [0, 60_000];
    const rpc = vi.fn(async () => REVIEW_DISPATCH_LIMIT);
    await createReviewDispatchHandler(() => times.shift() ?? 60_000)(job(), rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("fails on an invalid answer and does not run when aborted", async () => {
    const garbage = vi.fn(async () => "x");
    await expect(createReviewDispatchHandler()(job(), garbage)).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    const rpc = vi.fn(async () => 0);
    await expect(createReviewDispatchHandler()(job(controller.signal), rpc)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("is registered with the gateway handlers", () => {
    const handlers = createGatewayHandlers(
      () => undefined,
      () => createFakePaymentGateway(),
    );
    expect(typeof handlers["reviews.dispatch"]).toBe("function");
  });
});
