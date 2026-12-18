import { REVIEW_RATING_MAX, REVIEW_RATING_MIN } from "@/lib/shared/reviews/constants";
import { reviewTokenSchema } from "@/lib/shared/reviews/schemas";

export const ReviewDraftIssue = {
  Rating: "rating",
  Body: "body",
} as const;
export type ReviewDraftIssue = (typeof ReviewDraftIssue)[keyof typeof ReviewDraftIssue];

export type ReviewDraft = { rating: number | null; body: string };

export const REVIEW_RATING_VALUES: readonly number[] = Array.from(
  { length: REVIEW_RATING_MAX - REVIEW_RATING_MIN + 1 },
  (_, index) => REVIEW_RATING_MIN + index,
);

export const reviewDraftIssue = (draft: ReviewDraft, bodyMax: number): ReviewDraftIssue | null => {
  const rating = draft.rating;
  if (rating === null || !REVIEW_RATING_VALUES.includes(rating)) return ReviewDraftIssue.Rating;
  const body = draft.body.trim();
  if (body.length < 1 || body.length > bodyMax) return ReviewDraftIssue.Body;
  return null;
};

export const reviewTokenOf = (value: string | undefined): string | null => {
  const parsed = reviewTokenSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
