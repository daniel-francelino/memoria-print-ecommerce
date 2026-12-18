import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ReviewLoading, ReviewPage } from "@/components/site/shop/review-page";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { reviewTokenFromHash } from "@/lib/site/shop/review-hash-token";
import { deleteOwnReview, peekReview, submitReview } from "@/lib/site/shop/review.functions";
import type {
  ReviewDeleteInput,
  ReviewPeekInput,
  ReviewSubmitInput,
} from "@/lib/site/shop/review-types";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";
const REFERRER_NONE = "no-referrer";

const peek = (input: ReviewPeekInput) => peekReview({ data: input });
const submit = (input: ReviewSubmitInput) => submitReview({ data: input });
const remove = (input: ReviewDeleteInput) => deleteOwnReview({ data: input });

export const Route = createFileRoute("/(site)/_store/$lang/review")({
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
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setToken(reviewTokenFromHash(window.location.hash));
    window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);
  if (token === undefined) return <ReviewLoading />;
  return <ReviewPage token={token} onPeek={peek} onSubmit={submit} onDelete={remove} />;
}
