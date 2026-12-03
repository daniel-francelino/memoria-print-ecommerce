import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  NewsletterPageKind,
  NewsletterTokenPage,
} from "@/components/site/shop/newsletter-token-page";
import { unsubscribeNewsletter } from "@/lib/site/newsletter/newsletter.functions";
import { NewsletterUnsubscribeStatus } from "@/lib/site/newsletter/newsletter-types";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";
const REFERRER_NONE = "no-referrer";

const searchSchema = z.object({ token: z.string().max(128).optional() });

const run = async (input: { token: string }) =>
  (await unsubscribeNewsletter({ data: input })).status ===
  NewsletterUnsubscribeStatus.Unsubscribed;

export const Route = createFileRoute("/(site)/_store/newsletter/unsubscribe")({
  validateSearch: searchSchema,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).newsletter.unsubscribePageTitle },
      { name: "robots", content: ROBOTS_NOINDEX },
      { name: "referrer", content: REFERRER_NONE },
    ],
  }),
  component: Page,
});

function Page() {
  const { token } = Route.useSearch();
  return <NewsletterTokenPage kind={NewsletterPageKind.Unsubscribe} token={token} onRun={run} />;
}
