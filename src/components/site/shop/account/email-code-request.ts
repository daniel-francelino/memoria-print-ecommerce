import { requestAccountCode } from "@/lib/site/shop/account/account.functions";
import type { AccountCodeFlow } from "@/lib/site/shop/account/account-auth-flow";
import type { Language } from "@/lib/shared/content/types";

export const requestCodeFor = async (
  email: string,
  purpose: AccountCodeFlow,
  locale: Language,
): Promise<boolean> => {
  const outcome = await requestAccountCode({ data: { email: email.trim(), purpose, locale } });
  return outcome.ok;
};
