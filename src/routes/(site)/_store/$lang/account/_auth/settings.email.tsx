import { createFileRoute, redirect } from "@tanstack/react-router";
import { EmailChangeForm } from "@/components/site/shop/account/email-change-form";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { ACCOUNT_ROBOTS_NOINDEX } from "@/lib/site/shop/account/account-settings-paths";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { AccountChrome } from "@/lib/site/shop/account/account-chrome";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/settings/email")({
  staticData: { accountChrome: AccountChrome.None },
  beforeLoad: ({ context, location }) => {
    if (!context.session.signedIn || !context.session.stepUpActive) {
      throw redirect({ href: stepUpHref(context.language, location.publicHref) });
    }
  },
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.emailChange.title },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  component: EmailChangeForm,
});
