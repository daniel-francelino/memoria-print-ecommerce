import { ReviewStatus } from "@/lib/shared/reviews/types";

export const REVIEW_MODERATION_PAGE_SIZE = 10;

export const reviewTabs = [
  { value: ReviewStatus.Pending, label: "Pendentes" },
  { value: ReviewStatus.Approved, label: "Aprovadas" },
  { value: ReviewStatus.Rejected, label: "Rejeitadas" },
] as const;

export type ReviewTab = (typeof reviewTabs)[number]["value"];

export type ModerationReview = {
  id: string;
  version: number;
  status: ReviewStatus;
  rating: number;
  body: string;
  displayName: string | null;
  locale: string | null;
  createdAt: string;
  rejectionReason: string | null;
  moderatedAt: string | null;
  productName: string;
  variantLabel: string | null;
  orderCode: string;
};

export type ModerationReviewPage = {
  rows: ModerationReview[];
  page: number;
  hasMore: boolean;
};
