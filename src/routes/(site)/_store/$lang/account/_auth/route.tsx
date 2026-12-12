import { useQuery } from "@tanstack/react-query";
import { Outlet, createFileRoute, redirect, useMatches } from "@tanstack/react-router";
import { AccountHeader } from "@/components/site/shop/account/account-header";
import { AccountNav } from "@/components/site/shop/account/account-nav";
import { shopStickyTopClass } from "@/components/site/shop/shop-styles";
import { AccountChrome, accountChromeOf } from "@/lib/site/shop/account/account-chrome";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { ACCOUNT_RESPONSE_HEADERS } from "@/lib/site/shop/account/account-headers";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import { signInHref } from "@/lib/site/shop/account/account-area";

const ROBOTS_NOINDEX = "noindex";
const SESSION_STALE_MS = 5 * 60 * 1000;

export const Route = createFileRoute("/(site)/_store/$lang/account/_auth")({
  beforeLoad: async ({ location, context }) => {
    const session = await getAccountSession();
    if (!session.signedIn) {
      throw redirect({ href: signInHref(context.language, location.publicHref) });
    }
    return { session };
  },
  headers: () => ACCOUNT_RESPONSE_HEADERS,
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.orders },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: AccountLayout,
});

function AccountLayout() {
  const matches = useMatches();
  const chrome = accountChromeOf(matches);
  const { session } = Route.useRouteContext();
  const live = useQuery({
    queryKey: [QueryKey.AccountSession],
    queryFn: () => getAccountSession(),
    staleTime: SESSION_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const view = live.data ?? session;
  const panel = (
    <div className="min-w-0">
      <Outlet />
    </div>
  );
  if (chrome === AccountChrome.None) {
    return <div className="mx-auto w-full max-w-xl">{panel}</div>;
  }
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <aside className={cn("hidden min-w-0 flex-col gap-3 lg:sticky lg:flex", shopStickyTopClass)}>
        {view.signedIn ? <AccountHeader email={view.email} name={view.name} /> : null}
        <AccountNav />
      </aside>
      {panel}
    </div>
  );
}
