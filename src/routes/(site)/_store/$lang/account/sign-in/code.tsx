import { createFileRoute } from "@tanstack/react-router";
import { CodeStep } from "@/components/site/shop/account/code-step";
import { parseCodeSearch } from "@/lib/site/shop/account/account-auth-flow";
import { guardCodeRoute } from "@/lib/site/shop/account/account-public-guard";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/sign-in/code")({
  validateSearch: parseCodeSearch,
  beforeLoad: ({ search, context }) =>
    guardCodeRoute(context.language, search.purpose, search.returnTo, search.signUp === true),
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
  const { purpose, returnTo, signUp } = Route.useSearch();
  const { stepUpEmail } = Route.useRouteContext();
  return (
    <CodeStep
      key={`${purpose}:${signUp === true}`}
      purpose={purpose}
      returnTo={returnTo}
      signUp={signUp === true}
      stepUpEmail={stepUpEmail}
    />
  );
}
