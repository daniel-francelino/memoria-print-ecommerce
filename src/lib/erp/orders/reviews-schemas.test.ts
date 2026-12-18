import { describe, expect, it } from "vitest";
import {
  listReviewsSchema,
  moderationRowsSchema,
  reviewListArgs,
} from "@/lib/erp/orders/reviews-schemas";
import { REVIEW_MODERATION_PAGE_SIZE } from "@/lib/erp/orders/reviews-types";
import { reviewRejectSchema } from "@/lib/shared/reviews/schemas";

const id = "11111111-1111-4111-8111-111111111111";

describe("listReviewsSchema", () => {
  it("accepts moderation tabs only", () => {
    expect(listReviewsSchema.safeParse({ status: "pending", page: 1 }).success).toBe(true);
    expect(listReviewsSchema.safeParse({ status: "deleted", page: 1 }).success).toBe(false);
    expect(listReviewsSchema.safeParse({ status: "pending", page: 0 }).success).toBe(false);
  });
});

describe("reviewListArgs", () => {
  it("asks for one extra row to detect another page", () => {
    expect(reviewListArgs(1)).toEqual({ limit: REVIEW_MODERATION_PAGE_SIZE + 1, offset: 0 });
    expect(reviewListArgs(3).offset).toBe(2 * REVIEW_MODERATION_PAGE_SIZE);
  });
});

describe("reviewRejectSchema", () => {
  it("requires a trimmed reason of 3 to 500 characters", () => {
    expect(reviewRejectSchema.safeParse({ id, version: 1, reason: "  ab " }).success).toBe(false);
    expect(reviewRejectSchema.safeParse({ id, version: 1, reason: " abc " }).success).toBe(true);
    expect(reviewRejectSchema.safeParse({ id, version: 1, reason: "a".repeat(501) }).success).toBe(
      false,
    );
  });
});

describe("moderationRowsSchema", () => {
  const row = {
    id,
    version: 1,
    status: "pending",
    rating: 5,
    body: "Ótimo",
    displayName: null,
    locale: "pt-PT",
    createdAt: "2027-01-01T00:00:00Z",
    rejectionReason: null,
    moderatedAt: null,
    productName: "Print",
    variantLabel: null,
    orderCode: "MP-1",
  };

  it("parses the list payload", () => {
    expect(moderationRowsSchema.safeParse([row]).success).toBe(true);
  });

  it("rejects an out-of-range rating", () => {
    expect(moderationRowsSchema.safeParse([{ ...row, rating: 6 }]).success).toBe(false);
  });
});
