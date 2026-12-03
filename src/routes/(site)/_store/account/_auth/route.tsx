import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AccountNav } from "@/components/site/shop/account/account-nav";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import { signInHref } from "@/lib/site/shop/account/account-area";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/account/_auth")({
  beforeLoad: async ({ location }) => {
    const session = await getAccountSession();
    if (!session.signedIn) throw redirect({ href: signInHref(location.href) });
    return { session };
  },
  head: ({ matches }) => ({
    meta: [
      { title: shopTextsOf(matches).account.title.orders },
      { name: "robots", content: ROBOTS_NOINDEX },
    ],
  }),
  component: AccountLayout,
});

function AccountLayout() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <AccountNav />
      <Outlet />
    </div>
  );
}
