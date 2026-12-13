import { createFileRoute } from "@tanstack/react-router";
import { AccountShell, AccountShellWidth } from "@/components/site/shop/account/account-shell";
import { SettingsProfile } from "@/components/site/shop/account/settings-profile";
import { SettingsNewsletter } from "@/components/site/shop/account/settings-newsletter";
import { SettingsMoreLinks } from "@/components/site/shop/account/settings-more-links";
import { SettingsPageSkeleton } from "@/components/site/shop/account/settings-skeleton";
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
const PENDING_DELAY_MS = 150;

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
  pendingMs: PENDING_DELAY_MS,
  pendingComponent: SettingsPageSkeleton,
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
      <div className="flex flex-col gap-4">
        <SettingsProfile fallback={session} />
        <SettingsSignInMethods
          methods={signInMethodsOf(session.credentials)}
          stepUpActive={session.stepUpActive}
          googleAvailable={google.available}
          notice={notice === SettingsNotice.GoogleLinked ? texts.linkedNotice : null}
        />
        <SettingsNewsletter />
        <SettingsMoreLinks email={session.email} />
      </div>
    </AccountShell>
  );
}
