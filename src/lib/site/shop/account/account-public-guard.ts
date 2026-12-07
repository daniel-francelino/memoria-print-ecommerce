import { redirect } from "@tanstack/react-router";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import {
  AccountCodeFlow,
  CodeRouteDecision,
  decideCodeRoute,
  passwordStepHref,
} from "@/lib/site/shop/account/account-auth-flow";
import {
  ACCOUNT_PATH,
  ACCOUNT_RESET_PASSWORD_PATH,
  accountHref,
  resolveReturnTo,
} from "@/lib/site/shop/account/account-paths";

export const redirectWhenSignedIn = async (returnTo: string | undefined): Promise<void> => {
  const session = await getAccountSession().catch(() => null);
  if (session?.signedIn) throw redirect({ href: accountHref(resolveReturnTo(returnTo)) });
};

export const guardCodeRoute = async (
  purpose: AccountCodeFlow,
  returnTo: string | undefined,
  signUp = false,
): Promise<{ stepUpEmail: string | null }> => {
  const session = await getAccountSession().catch(() => null);
  if (!session) return { stepUpEmail: null };
  const decision = decideCodeRoute(purpose, session);
  if (decision === CodeRouteDecision.Redirect) {
    const fallback = purpose === AccountCodeFlow.Reset ? ACCOUNT_RESET_PASSWORD_PATH : ACCOUNT_PATH;
    const target = signUp ? passwordStepHref(returnTo, true) : resolveReturnTo(returnTo, fallback);
    throw redirect({ href: accountHref(target) });
  }
  const stepUpEmail =
    decision === CodeRouteDecision.StepUp && session.signedIn ? session.email : null;
  return { stepUpEmail };
};
