import { z } from "zod";
import {
  REVIEW_BODY_MAX,
  REVIEW_BODY_MIN,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
  REVIEW_REJECTION_REASON_MAX,
  REVIEW_REJECTION_REASON_MIN,
  REVIEW_TOKEN_BYTES,
} from "@/lib/shared/reviews/constants";
import { ReviewStatus } from "@/lib/shared/reviews/types";

const tokenHexLength = REVIEW_TOKEN_BYTES * 2;

export const reviewTokenSchema = z
  .string()
  .length(tokenHexLength)
  .regex(/^[0-9a-f]+$/);

export const reviewRatingSchema = z.number().int().min(REVIEW_RATING_MIN).max(REVIEW_RATING_MAX);

export const reviewBodySchema = z.string().trim().min(REVIEW_BODY_MIN).max(REVIEW_BODY_MAX);

export const reviewSubmitSchema = z.object({
  token: reviewTokenSchema,
  rating: reviewRatingSchema,
  body: reviewBodySchema,
  anonymous: z.boolean(),
});

export const reviewPeekSchema = z.object({ token: reviewTokenSchema });

export const reviewDeleteOwnSchema = z.object({ token: reviewTokenSchema });

export const reviewRejectSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().min(1),
  reason: z.string().trim().min(REVIEW_REJECTION_REASON_MIN).max(REVIEW_REJECTION_REASON_MAX),
});

export const reviewModerateSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().min(1),
});

export const reviewAdminListSchema = z.object({
  status: z.enum([ReviewStatus.Pending, ReviewStatus.Approved, ReviewStatus.Rejected]),
});
