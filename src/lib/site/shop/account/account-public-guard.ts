import { redirect } from "@tanstack/react-router";
import { AccountRoute, accountPath, accountRootPath } from "@/lib/shared/content/store-paths";
import type { Language } from "@/lib/shared/content/types";
import { getAccountSession } from "@/lib/site/shop/account/account.functions";
import {
  AccountCodeFlow,
  CodeRouteDecision,
  decideCodeRoute,
  passwordStepHref,
} from "@/lib/site/shop/account/account-auth-flow";
import type { AccountProfile } from "@/lib/site/shop/account/account-profile-types";
import { decideCheckoutGate } from "@/lib/site/shop/checkout-gate";
import {
  checkoutSignInHref,
  isCheckoutReturnTo,
  resolveReturnTo,
  safeReturnTo,
} from "@/lib/site/shop/account/account-paths";

export const redirectWhenSignedIn = async (
  language: Language,
  returnTo: string | undefined,
): Promise<void> => {
  const session = await getAccountSession().catch(() => null);
  if (session?.signedIn) {
    throw redirect({ href: resolveReturnTo(returnTo, accountRootPath(language)) });
  }
};

export const guardCodeRoute = async (
  language: Language,
  purpose: AccountCodeFlow,
  returnTo: string | undefined,
  signUp = false,
): Promise<{ stepUpEmail: string | null }> => {
  const session = await getAccountSession().catch(() => null);
  if (!session) return { stepUpEmail: null };
  const decision = decideCodeRoute(purpose, session);
  if (decision === CodeRouteDecision.Redirect) {
    const fallback =
      purpose === AccountCodeFlow.Reset
        ? accountPath(language, AccountRoute.ResetPassword)
        : accountRootPath(language);
    const target =
      signUp && !isCheckoutReturnTo(safeReturnTo(returnTo))
        ? passwordStepHref(language, returnTo, true)
        : resolveReturnTo(returnTo, fallback);
    throw redirect({ href: target });
  }
  const stepUpEmail =
    decision === CodeRouteDecision.StepUp && session.signedIn ? session.email : null;
  return { stepUpEmail };
};

export const guardCheckout = async (
  language: Language,
): Promise<{ accountEmail: string; profile: AccountProfile; version: number }> => {
  const session = await getAccountSession().catch(() => null);
  if (!session?.signedIn || !decideCheckoutGate(session).allow) {
    throw redirect({ href: checkoutSignInHref(language) });
  }
  const { name, phone, phoneCountry } = session;
  return {
    accountEmail: session.email,
    profile: { name, phone, phoneCountry },
    version: session.version,
  };
};
