import { createFileRoute } from "@tanstack/react-router";
import { SupportThread } from "@/components/site/shop/support/support-thread";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/support/$number")({
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).support.threadTitle },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  component: SupportThreadPage,
});

function SupportThreadPage() {
  const { number } = Route.useParams();
  return <SupportThread number={number} />;
}
