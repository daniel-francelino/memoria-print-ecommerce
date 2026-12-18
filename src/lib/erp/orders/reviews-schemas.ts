import { z } from "zod";
import { REVIEW_MODERATION_PAGE_SIZE } from "@/lib/erp/orders/reviews-types";
import { pageField } from "@/lib/shared/pagination";
import { reviewAdminListSchema } from "@/lib/shared/reviews/schemas";
import { ReviewStatus } from "@/lib/shared/reviews/types";

export const listReviewsSchema = reviewAdminListSchema.extend({ page: pageField });

export const moderationRowSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int(),
  status: z.nativeEnum(ReviewStatus),
  rating: z.number().int().min(1).max(5),
  body: z.string(),
  displayName: z.string().nullable(),
  locale: z.string().nullable(),
  createdAt: z.string(),
  rejectionReason: z.string().nullable(),
  moderatedAt: z.string().nullable(),
  productName: z.string(),
  variantLabel: z.string().nullable(),
  orderCode: z.string(),
});

export const moderationRowsSchema = z.array(moderationRowSchema);

export const reviewListArgs = (page: number) => ({
  limit: REVIEW_MODERATION_PAGE_SIZE + 1,
  offset: (page - 1) * REVIEW_MODERATION_PAGE_SIZE,
});
