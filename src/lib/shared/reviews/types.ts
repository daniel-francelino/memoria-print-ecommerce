import type { ValueOf } from "@/lib/shared/enums";

export const ReviewRequestStatus = {
  Scheduled: "scheduled",
  Sent: "sent",
  Skipped: "skipped",
  Void: "void",
} as const;
export type ReviewRequestStatus = ValueOf<typeof ReviewRequestStatus>;

export const ReviewStatus = {
  Pending: "pending",
  Approved: "approved",
  Rejected: "rejected",
  Deleted: "deleted",
} as const;
export type ReviewStatus = ValueOf<typeof ReviewStatus>;

export const ReviewLocale = {
  PtPt: "pt-PT",
  En: "en",
  Es: "es",
} as const;
export type ReviewLocale = ValueOf<typeof ReviewLocale>;

export type ReviewRating = 1 | 2 | 3 | 4 | 5;

export type PublicReview = {
  rating: ReviewRating;
  body: string;
  displayName: string | null;
  createdAt: string;
};

export type PublicReviewSummary = {
  count: number;
  average: number | null;
};
