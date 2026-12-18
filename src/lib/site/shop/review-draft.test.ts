import { describe, expect, it } from "vitest";
import {
  REVIEW_RATING_VALUES,
  ReviewDraftIssue,
  reviewDraftIssue,
  reviewTokenOf,
} from "@/lib/site/shop/review-draft";

describe("reviewDraftIssue", () => {
  it("requires a rating from 1 to 5", () => {
    expect(REVIEW_RATING_VALUES).toEqual([1, 2, 3, 4, 5]);
    expect(reviewDraftIssue({ rating: null, body: "ok" }, 100)).toBe(ReviewDraftIssue.Rating);
    expect(reviewDraftIssue({ rating: 0, body: "ok" }, 100)).toBe(ReviewDraftIssue.Rating);
    expect(reviewDraftIssue({ rating: 6, body: "ok" }, 100)).toBe(ReviewDraftIssue.Rating);
  });

  it("requires a trimmed body within the limit", () => {
    expect(reviewDraftIssue({ rating: 5, body: "   " }, 100)).toBe(ReviewDraftIssue.Body);
    expect(reviewDraftIssue({ rating: 5, body: "a".repeat(101) }, 100)).toBe(ReviewDraftIssue.Body);
    expect(reviewDraftIssue({ rating: 5, body: " a".repeat(50) }, 100)).toBeNull();
  });
});

describe("reviewTokenOf", () => {
  it("accepts only 64 lowercase hex characters", () => {
    const token = "ab".repeat(32);
    expect(reviewTokenOf(token)).toBe(token);
    expect(reviewTokenOf("AB".repeat(32))).toBeNull();
    expect(reviewTokenOf("ab")).toBeNull();
    expect(reviewTokenOf(undefined)).toBeNull();
  });
});
