import type { QueryClient } from "@tanstack/react-query";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  updateAccountCurrency,
  updateAccountPreferences,
} from "@/lib/site/shop/account/account-orders.functions";
import { ACCOUNT_PREFERENCE_LOCALES } from "@/lib/site/shop/account/account-orders-types";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

const LOCALE_BASE_LENGTH = 2;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

let queue: Promise<void> = Promise.resolve();
let lastCurrency: { email: string; code: string } | null = null;

const enqueue = (task: () => Promise<void>) => {
  queue = queue.then(task).catch(() => undefined);
  return queue;
};

type SignedInView = Extract<AccountSessionView, { signedIn: true }>;

const signedInSession = (queryClient: QueryClient): SignedInView | null => {
  const view = queryClient.getQueryData<AccountSessionView>([QueryKey.AccountSession]);
  return view?.signedIn ? view : null;
};

export const persistPreferredLanguage = (queryClient: QueryClient, language: string) => {
  const session = signedInSession(queryClient);
  if (!session) return Promise.resolve();
  const next = ACCOUNT_PREFERENCE_LOCALES.find((locale) => locale === language);
  if (!next) return Promise.resolve();
  if ((session.locale ?? "").slice(0, LOCALE_BASE_LENGTH).toLowerCase() === next) {
    return Promise.resolve();
  }
  return enqueue(async () => {
    const current = signedInSession(queryClient);
    if (!current) return;
    const outcome = await updateAccountPreferences({
      data: { locale: next, version: current.version },
    });
    if (outcome.ok) {
      const updated: SignedInView = { ...current, locale: next, version: outcome.version };
      queryClient.setQueryData<AccountSessionView>([QueryKey.AccountSession], updated);
      return;
    }
    if (outcome.conflict) {
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountSession] });
    }
  });
};

export const persistPreferredCurrency = (queryClient: QueryClient, currency: string) => {
  const session = signedInSession(queryClient);
  if (!session || !CURRENCY_PATTERN.test(currency)) return Promise.resolve();
  if (lastCurrency?.email === session.email && lastCurrency.code === currency) {
    return Promise.resolve();
  }
  return enqueue(async () => {
    const outcome = await updateAccountCurrency({ data: { currency } });
    if (outcome.ok) lastCurrency = { email: session.email, code: currency };
  });
};

export const resetPreferenceSync = () => {
  lastCurrency = null;
  queue = Promise.resolve();
};
