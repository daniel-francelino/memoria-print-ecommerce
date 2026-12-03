import { ACCOUNT_PATH, ACCOUNT_SETTINGS_PATH } from "@/lib/site/shop/account/account-paths";
import {
  AccountCredentialKind,
  AccountActionReason,
  type AccountActionOutcome,
} from "@/lib/site/shop/account/account-types";
import { ACCOUNT_PREFERENCE_LOCALES } from "@/lib/site/shop/account/account-orders-types";

export const ACCOUNT_LINK_PATH = `${ACCOUNT_PATH}/link`;
export const ACCOUNT_SETTINGS_SESSIONS_PATH = `${ACCOUNT_SETTINGS_PATH}/sessions`;
export const ACCOUNT_SETTINGS_EMAIL_PATH = `${ACCOUNT_SETTINGS_PATH}/email`;
export const ACCOUNT_SETTINGS_DELETE_PATH = `${ACCOUNT_SETTINGS_PATH}/delete`;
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

export const linkedHref = (): string =>
  `${ACCOUNT_SETTINGS_PATH}?${SETTINGS_NOTICE_PARAM}=${SettingsNotice.GoogleLinked}`;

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
