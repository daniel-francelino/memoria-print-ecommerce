import { createFileRoute } from "@tanstack/react-router";
import { SupportNewForm } from "@/components/site/shop/support/support-new-form";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { parseSupportNewSearch } from "@/lib/site/shop/support/support-paths";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/support/new")({
  validateSearch: parseSupportNewSearch,
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).support.newTitle },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  component: SupportNewPage,
});

function SupportNewPage() {
  const search = Route.useSearch();
  return <SupportNewForm search={search} />;
}
