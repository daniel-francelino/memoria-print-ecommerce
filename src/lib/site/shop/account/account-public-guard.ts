import { redirect } from "@tanstack/react-router";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import { accountHref, resolveReturnTo } from "@/lib/site/shop/account/account-paths";

export const redirectWhenSignedIn = async (returnTo: string | undefined): Promise<void> => {
  const session = await getAccountSession().catch(() => null);
  if (session?.signedIn) throw redirect({ href: accountHref(resolveReturnTo(returnTo)) });
};
