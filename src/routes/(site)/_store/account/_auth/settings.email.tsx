import { createFileRoute, redirect } from "@tanstack/react-router";
import { EmailChangeForm } from "@/components/site/shop/account/email-change-form";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import {
  ACCOUNT_PRIVATE_HEADERS,
  ACCOUNT_ROBOTS_NOINDEX,
} from "@/lib/site/shop/account/account-settings-paths";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

export const Route = createFileRoute("/(site)/_store/account/_auth/settings/email")({
  beforeLoad: ({ context, location }) => {
    if (!context.session.signedIn || !context.session.stepUpActive) {
      throw redirect({ href: stepUpHref(location.href) });
    }
  },
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.emailChange.title },
      { name: "robots", content: ACCOUNT_ROBOTS_NOINDEX },
    ],
  }),
  headers: () => ACCOUNT_PRIVATE_HEADERS,
  component: EmailChangeForm,
});
