import { createFileRoute } from "@tanstack/react-router";
import { AccountState, AccountStateKind } from "@/components/site/shop/account/account-state";
import { LinkGoogleForm } from "@/components/site/shop/account/link-google-form";
import { NO_PENDING_LINK } from "@/lib/site/shop/account/account-google-link";
import { getGoogleLinkPending } from "@/lib/site/shop/account/account-google-link.functions";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/link")({
  loader: () => getGoogleLinkPending().catch(() => NO_PENDING_LINK),
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.linkGoogle.title },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  component: LinkPage,
});

function LinkPage() {
  const link = Route.useLoaderData();
  if (!link.pending) return <AccountState kind={AccountStateKind.Expired} />;
  return <LinkGoogleForm maskedEmail={link.maskedEmail} />;
}
