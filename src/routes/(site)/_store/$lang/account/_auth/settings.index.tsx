import { createFileRoute } from "@tanstack/react-router";
import { AccountSignOutButton } from "@/components/site/shop/account/account-sign-out";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { SettingsLanguageForm } from "@/components/site/shop/account/settings-language-form";
import { SettingsNewsletter } from "@/components/site/shop/account/settings-newsletter";
import { SettingsMoreLinks } from "@/components/site/shop/account/settings-more-links";
import { SettingsSignInMethods } from "@/components/site/shop/account/settings-sign-in-methods";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { getGoogleAvailability } from "@/lib/site/shop/account/account-google.functions";
import {
  SettingsNotice,
  parseSettingsSearch,
  signInMethodsOf,
} from "@/lib/site/shop/account/account-settings";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth/settings/")({
  validateSearch: parseSettingsSearch,
  loader: () => getGoogleAvailability().catch(() => ({ available: false })),
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.settings },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  component: SettingsPage,
});

function SettingsPage() {
  const texts = useShopTexts().account.settings;
  const { session } = Route.useRouteContext();
  const { notice } = Route.useSearch();
  const google = Route.useLoaderData();
  if (!session.signedIn) return null;
  return (
    <AccountShell heading={texts.heading} lead={texts.lead} width={AccountShellWidth.App}>
      <SettingsSignInMethods
        methods={signInMethodsOf(session.credentials)}
        stepUpActive={session.stepUpActive}
        googleAvailable={google.available}
        notice={notice === SettingsNotice.GoogleLinked ? texts.linkedNotice : null}
      />
      <SettingsLanguageForm locale={session.locale} version={session.version} />
      <SettingsNewsletter />
      <SettingsMoreLinks email={session.email} />
      <AccountSignOutButton />
    </AccountShell>
  );
}
