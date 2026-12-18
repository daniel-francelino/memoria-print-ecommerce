import { describe, expect, it, vi } from "vitest";
import { ServiceRpc, ServiceRpcError } from "@/lib/shared/supabase/service.server";
import {
  runReviewDelete,
  runReviewPeek,
  runReviewSubmit,
  type ReviewDeps,
} from "@/lib/site/shop/review";
import {
  ReviewFormStatus,
  reviewDeleteInputSchema,
  reviewPeekInputSchema,
  reviewSubmitInputSchema,
} from "@/lib/site/shop/review-types";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

const caller = { ipHash: "ab".repeat(32) };
const token = "cd".repeat(32);

const build = (answer: unknown, allow: (key: string) => boolean = () => true) => {
  const rpc = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const allowed = vi.fn(async (key: string) => allow(key));
  const deps: ReviewDeps = { rpc, allowed, hmac: async (value) => `h(${value})` };
  return { deps, rpc, allowed };
};

const failure = (message: string) => new ServiceRpcError("service_rpc_failed", message, "P0001");

describe("review input schemas", () => {
  it("reject malformed tokens and out of range ratings", () => {
    expect(reviewPeekInputSchema.safeParse({ token: "short" }).success).toBe(false);
    expect(reviewDeleteInputSchema.safeParse({ token }).success).toBe(true);
    const base = { token, body: "great", anonymous: false };
    expect(reviewSubmitInputSchema.safeParse({ ...base, rating: 5 }).success).toBe(true);
    expect(reviewSubmitInputSchema.safeParse({ ...base, rating: 6 }).success).toBe(false);
    expect(reviewSubmitInputSchema.safeParse({ ...base, rating: 3, body: " " }).success).toBe(
      false,
    );
    expect(
      reviewSubmitInputSchema.safeParse({ ...base, rating: 3, body: "a".repeat(2001) }).success,
    ).toBe(false);
  });
});

describe("runReviewPeek", () => {
  it("returns the form data for a valid token", async () => {
    const { deps, rpc } = build({
      productName: "Print A",
      variantLabel: "30x40",
      bodyMax: 2000,
      canShowFirstName: true,
    });
    const out = await runReviewPeek(deps, caller, { token });
    expect(out).toEqual({
      status: ReviewFormStatus.Ready,
      productName: "Print A",
      variantLabel: "30x40",
      bodyMax: 2000,
      canShowFirstName: true,
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ReviewPeek, { p_token: token });
  });

  it("answers the same generic status for any rpc failure or odd answer", async () => {
    const bad = await runReviewPeek(build(failure("review_token_invalid")).deps, caller, { token });
    const odd = await runReviewPeek(build({ nope: 1 }).deps, caller, { token });
    expect(bad).toEqual({ status: ReviewFormStatus.Invalid });
    expect(odd).toEqual({ status: ReviewFormStatus.Invalid });
  });

  it("is rate limited per ip and per token hash before calling the rpc", async () => {
    const byIp = build({}, (key) => !key.startsWith("review-peek:ip"));
    expect(await runReviewPeek(byIp.deps, caller, { token })).toEqual({
      status: ReviewFormStatus.RateLimited,
    });
    const byToken = build({}, (key) => !key.startsWith("review-token"));
    expect(await runReviewPeek(byToken.deps, caller, { token })).toEqual({
      status: ReviewFormStatus.RateLimited,
    });
    expect(byIp.rpc).not.toHaveBeenCalled();
    expect(byToken.rpc).not.toHaveBeenCalled();
    expect(byToken.allowed).toHaveBeenCalledWith(`review-token:h(${token})`, 30, "1 hour");
  });
});

describe("runReviewSubmit", () => {
  const input = { token, rating: 4, body: "Lovely", anonymous: true };

  it("passes the arguments and reports submitted", async () => {
    const { deps, rpc } = build({ status: "pending" });
    expect(await runReviewSubmit(deps, caller, input)).toEqual({
      status: ReviewFormStatus.Submitted,
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.ReviewSubmit, {
      p_token: token,
      p_rating: 4,
      p_body: "Lovely",
      p_anonymous: true,
    });
  });

  it("maps token errors to invalid and content errors to rejected, never leaking the message", async () => {
    const invalid = await runReviewSubmit(
      build(failure("review_token_invalid")).deps,
      caller,
      input,
    );
    const rejected = await runReviewSubmit(
      build(failure("review_body_invalid")).deps,
      caller,
      input,
    );
    const unknown = await runReviewSubmit(
      build(new Error("select * from secrets")).deps,
      caller,
      input,
    );
    expect(invalid).toEqual({ status: ReviewFormStatus.Invalid });
    expect(rejected).toEqual({ status: ReviewFormStatus.Rejected });
    expect(unknown).toEqual({ status: ReviewFormStatus.Invalid });
  });

  it("is rate limited", async () => {
    const { deps, rpc } = build({}, () => false);
    expect(await runReviewSubmit(deps, caller, input)).toEqual({
      status: ReviewFormStatus.RateLimited,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("runReviewDelete", () => {
  it("deletes with a valid token and answers invalid otherwise", async () => {
    const ok = build({ status: "deleted" });
    expect(await runReviewDelete(ok.deps, caller, { token })).toEqual({
      status: ReviewFormStatus.Deleted,
    });
    expect(ok.rpc).toHaveBeenCalledWith(ServiceRpc.ReviewDeleteOwn, { p_token: token });
    const bad = build(failure("review_token_invalid"));
    expect(await runReviewDelete(bad.deps, caller, { token })).toEqual({
      status: ReviewFormStatus.Invalid,
    });
  });

  it("is rate limited", async () => {
    const { deps } = build({}, () => false);
    expect(await runReviewDelete(deps, caller, { token })).toEqual({
      status: ReviewFormStatus.RateLimited,
    });
  });
});
