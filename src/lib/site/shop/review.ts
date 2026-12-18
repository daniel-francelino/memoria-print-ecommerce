import { logError } from "@/lib/shared/logger";
import { REVIEW_BODY_MAX } from "@/lib/shared/reviews/constants";
import {
  ServiceRpc,
  ServiceRpcError,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import {
  ReviewFormStatus,
  reviewPeekAnswerSchema,
  type ReviewDeleteInput,
  type ReviewDeleteOutput,
  type ReviewPeekInput,
  type ReviewPeekOutput,
  type ReviewSubmitInput,
  type ReviewSubmitOutput,
} from "@/lib/site/shop/review-types";

const TEN_MINUTES = "10 minutes";
const HOUR = "1 hour";
const PEEK_PER_IP = 30;
const SUBMIT_PER_IP = 10;
const DELETE_PER_IP = 10;
const PER_TOKEN = 30;
const PEEK_SCOPE = "review-peek:ip";
const SUBMIT_SCOPE = "review-submit:ip";
const DELETE_SCOPE = "review-delete:ip";
const TOKEN_SCOPE = "review-token";
const RATING_INVALID = "review_rating_invalid";
const BODY_INVALID = "review_body_invalid";

export type ReviewDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  allowed: (key: string, limit: number, window: string) => Promise<boolean>;
  hmac: (value: string) => Promise<string>;
};

export type ReviewCaller = { ipHash: string };

const failureCode = (error: unknown) => (error instanceof ServiceRpcError ? error.code : "unknown");

const isValidationFailure = (error: unknown) =>
  error instanceof ServiceRpcError &&
  (error.message.includes(RATING_INVALID) || error.message.includes(BODY_INVALID));

const withinLimits = async (
  deps: ReviewDeps,
  caller: ReviewCaller,
  token: string,
  scope: string,
  perIp: number,
) =>
  (await deps.allowed(`${scope}:${caller.ipHash}`, perIp, TEN_MINUTES)) &&
  (await deps.allowed(`${TOKEN_SCOPE}:${await deps.hmac(token)}`, PER_TOKEN, HOUR));

export const runReviewPeek = async (
  deps: ReviewDeps,
  caller: ReviewCaller,
  input: ReviewPeekInput,
): Promise<ReviewPeekOutput> => {
  if (!(await withinLimits(deps, caller, input.token, PEEK_SCOPE, PEEK_PER_IP))) {
    return { status: ReviewFormStatus.RateLimited };
  }
  try {
    const raw = await deps.rpc(ServiceRpc.ReviewPeek, { p_token: input.token });
    const parsed = reviewPeekAnswerSchema.safeParse(raw);
    if (!parsed.success) return { status: ReviewFormStatus.Invalid };
    return {
      status: ReviewFormStatus.Ready,
      productName: parsed.data.productName,
      variantLabel: parsed.data.variantLabel ?? null,
      bodyMax: Math.min(parsed.data.bodyMax, REVIEW_BODY_MAX),
      canShowFirstName: parsed.data.canShowFirstName,
    };
  } catch (error) {
    logError("[review] peek failed:", failureCode(error));
    return { status: ReviewFormStatus.Invalid };
  }
};

export const runReviewSubmit = async (
  deps: ReviewDeps,
  caller: ReviewCaller,
  input: ReviewSubmitInput,
): Promise<ReviewSubmitOutput> => {
  if (!(await withinLimits(deps, caller, input.token, SUBMIT_SCOPE, SUBMIT_PER_IP))) {
    return { status: ReviewFormStatus.RateLimited };
  }
  try {
    await deps.rpc(ServiceRpc.ReviewSubmit, {
      p_token: input.token,
      p_rating: input.rating,
      p_body: input.body,
      p_anonymous: input.anonymous,
    });
    return { status: ReviewFormStatus.Submitted };
  } catch (error) {
    logError("[review] submit failed:", failureCode(error));
    return {
      status: isValidationFailure(error) ? ReviewFormStatus.Rejected : ReviewFormStatus.Invalid,
    };
  }
};

export const runReviewDelete = async (
  deps: ReviewDeps,
  caller: ReviewCaller,
  input: ReviewDeleteInput,
): Promise<ReviewDeleteOutput> => {
  if (!(await withinLimits(deps, caller, input.token, DELETE_SCOPE, DELETE_PER_IP))) {
    return { status: ReviewFormStatus.RateLimited };
  }
  try {
    await deps.rpc(ServiceRpc.ReviewDeleteOwn, { p_token: input.token });
    return { status: ReviewFormStatus.Deleted };
  } catch (error) {
    logError("[review] delete failed:", failureCode(error));
    return { status: ReviewFormStatus.Invalid };
  }
};
