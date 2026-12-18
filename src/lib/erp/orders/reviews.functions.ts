import { createServerFn } from "@tanstack/react-start";
import {
  listReviewsSchema,
  moderationRowsSchema,
  reviewListArgs,
} from "@/lib/erp/orders/reviews-schemas";
import {
  REVIEW_MODERATION_PAGE_SIZE,
  type ModerationReviewPage,
} from "@/lib/erp/orders/reviews-types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { reviewModerateSchema, reviewRejectSchema } from "@/lib/shared/reviews/schemas";
import { denied, fail, parseOutput, type Result } from "@/lib/shared/server-utils";

const LOAD_ERROR = "Não foi possível carregar as avaliações.";

export const listReviewsForModeration = createServerFn({ method: "GET" })
  .validator(listReviewsSchema)
  .handler(async ({ data }): Promise<Result<ModerationReviewPage>> => {
    const caller = await requireActionServer(Action.Orders.ModerateReviews);
    if (!caller) return denied;

    const args = reviewListArgs(data.page);
    const { data: raw, error } = await caller.supabase.rpc("review_admin_list", {
      p_status: data.status,
      p_limit: args.limit,
      p_offset: args.offset,
    });
    if (error) return fail(error, LOAD_ERROR);

    const parsed = parseOutput(moderationRowsSchema, raw, LOAD_ERROR);
    if (!parsed.ok) return parsed;

    return {
      ok: true,
      page: data.page,
      hasMore: parsed.value.length > REVIEW_MODERATION_PAGE_SIZE,
      rows: parsed.value.slice(0, REVIEW_MODERATION_PAGE_SIZE),
    };
  });

export const approveReview = createServerFn({ method: "POST" })
  .validator(reviewModerateSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ModerateReviews);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("review_admin_approve", {
      p_id: data.id,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível aprovar a avaliação.");
    return { ok: true };
  });

export const rejectReview = createServerFn({ method: "POST" })
  .validator(reviewRejectSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ModerateReviews);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("review_admin_reject", {
      p_id: data.id,
      p_version: data.version,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível rejeitar a avaliação.");
    return { ok: true };
  });

export const deleteReview = createServerFn({ method: "POST" })
  .validator(reviewModerateSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Orders.ModerateReviews);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("review_admin_delete", {
      p_id: data.id,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível apagar a avaliação.");
    return { ok: true };
  });
