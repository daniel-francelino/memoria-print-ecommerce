import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { WaitlistTokenPage } from "@/components/site/shop/waitlist-token-page";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { WaitlistPageKind } from "@/lib/site/shop/waitlist-page";
import { confirmWaitlist } from "@/lib/site/shop/waitlist.functions";

const ROBOTS_NOINDEX = "noindex";
const REFERRER_NONE = "no-referrer";

const searchSchema = z.object({ token: z.string().max(128).optional() });

const run = async (token: string) => (await confirmWaitlist({ data: { token } })).ok;

export const Route = createFileRoute("/(site)/_store/shop/waitlist/confirm")({
  validateSearch: searchSchema,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).waitlistPages.confirmPageTitle },
      { name: "robots", content: ROBOTS_NOINDEX },
      { name: "referrer", content: REFERRER_NONE },
    ],
  }),
  component: Page,
});

function Page() {
  const { token } = Route.useSearch();
  return <WaitlistTokenPage kind={WaitlistPageKind.Confirm} token={token} onRun={run} />;
}
