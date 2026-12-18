import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ReviewPage } from "@/components/site/shop/review-page";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { reviewTokenOf } from "@/lib/site/shop/review-draft";
import { deleteOwnReview, peekReview, submitReview } from "@/lib/site/shop/review.functions";
import type {
  ReviewDeleteInput,
  ReviewPeekInput,
  ReviewSubmitInput,
} from "@/lib/site/shop/review-types";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";
const REFERRER_NONE = "no-referrer";

const searchSchema = z.object({ token: z.string().max(128).optional() });

const peek = (input: ReviewPeekInput) => peekReview({ data: input });
const submit = (input: ReviewSubmitInput) => submitReview({ data: input });
const remove = (input: ReviewDeleteInput) => deleteOwnReview({ data: input });

export const Route = createFileRoute("/(site)/_store/$lang/review")({
  validateSearch: searchSchema,
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).reviewForm.pageTitle },
      { name: "robots", content: ROBOTS_NOINDEX },
      { name: "referrer", content: REFERRER_NONE },
    ],
  }),
  component: Page,
});

function Page() {
  const { token } = Route.useSearch();
  return (
    <ReviewPage token={reviewTokenOf(token)} onPeek={peek} onSubmit={submit} onDelete={remove} />
  );
}
