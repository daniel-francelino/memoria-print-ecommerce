import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  NewsletterPageKind,
  NewsletterTokenPage,
} from "@/components/site/shop/newsletter-token-page";
import { confirmNewsletter } from "@/lib/site/newsletter/newsletter.functions";
import { NewsletterConfirmStatus } from "@/lib/site/newsletter/newsletter-types";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";
const REFERRER_NONE = "no-referrer";

const searchSchema = z.object({ token: z.string().max(128).optional() });

const run = async (input: { token: string }) =>
  (await confirmNewsletter({ data: input })).status === NewsletterConfirmStatus.Confirmed;

export const Route = createFileRoute("/(site)/_store/newsletter/confirm")({
  validateSearch: searchSchema,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).newsletter.confirmPageTitle },
      { name: "robots", content: ROBOTS_NOINDEX },
      { name: "referrer", content: REFERRER_NONE },
    ],
  }),
  component: Page,
});

function Page() {
  const { token } = Route.useSearch();
  return <NewsletterTokenPage kind={NewsletterPageKind.Confirm} token={token} onRun={run} />;
}
