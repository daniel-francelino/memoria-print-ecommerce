import { createFileRoute } from "@tanstack/react-router";
import { CodeStep } from "@/components/site/shop/account/code-step";
import { parseCodeSearch } from "@/lib/site/shop/account/account-auth-flow";
import { guardCodeRoute } from "@/lib/site/shop/account/account-public-guard";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/account/sign-in/code")({
  validateSearch: parseCodeSearch,
  beforeLoad: ({ search }) => guardCodeRoute(search.purpose, search.returnTo),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.code },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: CodePage,
});

function CodePage() {
  const { purpose, returnTo } = Route.useSearch();
  const { stepUpEmail } = Route.useRouteContext();
  return <CodeStep key={purpose} purpose={purpose} returnTo={returnTo} stepUpEmail={stepUpEmail} />;
}
