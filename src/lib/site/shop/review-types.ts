import { z } from "zod";
import {
  reviewDeleteOwnSchema,
  reviewPeekSchema,
  reviewSubmitSchema,
} from "@/lib/shared/reviews/schemas";

export const ReviewFormStatus = {
  Ready: "ready",
  Submitted: "submitted",
  Deleted: "deleted",
  Invalid: "invalid",
  Rejected: "rejected",
  RateLimited: "rate_limited",
} as const;
export type ReviewFormStatus = (typeof ReviewFormStatus)[keyof typeof ReviewFormStatus];

export const reviewPeekInputSchema = reviewPeekSchema;
export const reviewSubmitInputSchema = reviewSubmitSchema;
export const reviewDeleteInputSchema = reviewDeleteOwnSchema;

export type ReviewPeekInput = z.infer<typeof reviewPeekInputSchema>;
export type ReviewSubmitInput = z.infer<typeof reviewSubmitInputSchema>;
export type ReviewDeleteInput = z.infer<typeof reviewDeleteInputSchema>;

export const reviewPeekAnswerSchema = z.object({
  productName: z.string().max(300),
  variantLabel: z.string().max(300).nullable().optional(),
  bodyMax: z.number().int().positive(),
  canShowFirstName: z.boolean(),
});

export type ReviewPeekOutput =
  | {
      status: typeof ReviewFormStatus.Ready;
      productName: string;
      variantLabel: string | null;
      bodyMax: number;
      canShowFirstName: boolean;
    }
  | { status: typeof ReviewFormStatus.Invalid }
  | { status: typeof ReviewFormStatus.RateLimited };

export type ReviewSubmitOutput =
  | { status: typeof ReviewFormStatus.Submitted }
  | { status: typeof ReviewFormStatus.Rejected }
  | { status: typeof ReviewFormStatus.Invalid }
  | { status: typeof ReviewFormStatus.RateLimited };

export type ReviewDeleteOutput =
  | { status: typeof ReviewFormStatus.Deleted }
  | { status: typeof ReviewFormStatus.Invalid }
  | { status: typeof ReviewFormStatus.RateLimited };
