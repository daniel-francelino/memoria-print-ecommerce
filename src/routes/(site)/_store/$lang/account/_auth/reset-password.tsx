import { createFileRoute, redirect } from "@tanstack/react-router";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { PasswordForm } from "@/components/site/shop/account/password-form";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { parsePasswordStepSearch } from "@/lib/site/shop/account/account-auth-flow";
import { stepUpHref } from "@/lib/site/shop/account/account-area";
import { AccountCredentialKind } from "@/lib/site/shop/account/account-types";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { AccountChrome } from "@/lib/site/shop/account/account-chrome";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/reset-password")({
  staticData: { accountChrome: AccountChrome.None },
  validateSearch: parsePasswordStepSearch,
  beforeLoad: ({ context, location }) => {
    if (!context.session.signedIn || !context.session.stepUpActive) {
      throw redirect({ href: stepUpHref(context.language, location.publicHref) });
    }
  },
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.resetPassword },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const texts = useShopTexts().account;
  const { session } = Route.useRouteContext();
  const { signUp, returnTo } = Route.useSearch();
  const hasPassword =
    session.signedIn && session.credentials.includes(AccountCredentialKind.Password);
  return (
    <AccountShell
      heading={texts.heading.resetPassword}
      lead={texts.lead.resetPassword}
      width={AccountShellWidth.Auth}
    >
      <PasswordForm
        canSkip={!hasPassword && signUp !== true}
        signUp={signUp === true}
        returnTo={returnTo}
      />
    </AccountShell>
  );
}
