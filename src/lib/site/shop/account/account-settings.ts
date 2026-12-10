import { AccountRoute, accountPath } from "@/lib/shared/content/store-paths";
import type { Language } from "@/lib/shared/content/types";
import {
  AccountCredentialKind,
  AccountActionReason,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";
import { ACCOUNT_PREFERENCE_LOCALES } from "@/lib/site/shop/account/account-orders-types";

export const GOOGLE_LINK_INTENT = "link";
export const SETTINGS_NOTICE_PARAM = "notice";

export const SettingsNotice = { GoogleLinked: "google_linked" } as const;
export type SettingsNotice = (typeof SettingsNotice)[keyof typeof SettingsNotice];

export type PreferenceLocale = (typeof ACCOUNT_PREFERENCE_LOCALES)[number];
export const DEFAULT_PREFERENCE_LOCALE: PreferenceLocale = "pt";
export const PREFERENCE_LOCALES: readonly PreferenceLocale[] = ACCOUNT_PREFERENCE_LOCALES;

export const parseSettingsSearch = (
  search: Record<string, unknown>,
): { notice?: SettingsNotice } =>
  search[SETTINGS_NOTICE_PARAM] === SettingsNotice.GoogleLinked
    ? { notice: SettingsNotice.GoogleLinked }
    : {};

export const linkedHref = (language: Language): string =>
  `${accountPath(language, AccountRoute.Settings)}?${SETTINGS_NOTICE_PARAM}=${SettingsNotice.GoogleLinked}`;

export const preferenceLocaleOf = (value: string | null | undefined): PreferenceLocale => {
  const base = (value ?? "").slice(0, 2).toLowerCase();
  return PREFERENCE_LOCALES.find((locale) => locale === base) ?? DEFAULT_PREFERENCE_LOCALE;
};

export type SignInMethods = { password: boolean; google: boolean };

export const signInMethodsOf = (credentials: readonly AccountCredentialKind[]): SignInMethods => ({
  password: credentials.includes(AccountCredentialKind.Password),
  google: credentials.includes(AccountCredentialKind.OauthGoogle),
});

export const SettingsStepUpAction = {
  Proceed: "proceed",
  StepUp: "step_up",
} as const;
export type SettingsStepUpAction = (typeof SettingsStepUpAction)[keyof typeof SettingsStepUpAction];

export const stepUpActionOf = (stepUpActive: boolean): SettingsStepUpAction =>
  stepUpActive ? SettingsStepUpAction.Proceed : SettingsStepUpAction.StepUp;

export const needsStepUp = (outcome: AccountActionOutcome): boolean =>
  !outcome.ok && outcome.reason === AccountActionReason.StepUpRequired;
