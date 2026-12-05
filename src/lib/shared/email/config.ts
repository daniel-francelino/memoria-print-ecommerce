export type ReadEnv = (name: string) => string | undefined;

export const EmailEnv = {
  Provider: "EMAIL_PROVIDER",
  AppEnv: "APP_ENV",
  HttpEnabled: "EMAIL_HTTP_ENABLED",
  HttpEndpoint: "EMAIL_HTTP_ENDPOINT",
  HttpApiKey: "EMAIL_HTTP_API_KEY",
  FromTransactional: "EMAIL_FROM_TRANSACTIONAL",
  FromMarketing: "EMAIL_FROM_MARKETING",
  ReplyTo: "EMAIL_REPLY_TO",
  WebhookSecret: "EMAIL_WEBHOOK_SECRET",
  MarketingEndpoint: "EMAIL_MARKETING_ENDPOINT",
  MarketingApiKey: "EMAIL_MARKETING_API_KEY",
  MarketingWebhookSecret: "EMAIL_MARKETING_WEBHOOK_SECRET",
} as const;

export const EmailProviderName = {
  None: "none",
  Log: "log",
  Http: "http",
} as const;
export type EmailProviderName = (typeof EmailProviderName)[keyof typeof EmailProviderName];

export const EMAIL_HTTP_ENABLED_VALUE = "true";
export const EMAIL_DISPLAY_NAME = "Memoria Print";
export const EMAIL_LOG_TAG = "email_log_sender";
export const EMAIL_CONFIG_TAG = "email_config";

export const EmailConfigIssue = {
  UnknownProvider: "email_provider_unrecognized",
  LogRefused: "email_log_refused_outside_development",
  HttpDisabled: "email_http_not_enabled",
  HttpIncomplete: "email_http_incomplete",
  HttpEndpointInvalid: "email_http_endpoint_invalid",
  HttpEnvRequired: "email_http_app_env_required",
  HttpAddressInvalid: "email_http_address_invalid",
  MarketingIncomplete: "email_marketing_incomplete",
} as const;
export type EmailConfigIssue = (typeof EmailConfigIssue)[keyof typeof EmailConfigIssue];

const LIVE_APP_ENVS = new Set(["live", "production", "prod"]);
const KNOWN_APP_ENVS = new Set(["live", "test"]);

export const isLiveAppEnv = (appEnv: string | undefined) =>
  appEnv !== undefined && LIVE_APP_ENVS.has(appEnv.trim().toLowerCase());

export const isKnownAppEnv = (appEnv: string | undefined) =>
  appEnv !== undefined && KNOWN_APP_ENVS.has(appEnv.trim().toLowerCase());

export const providerNameOf = (raw: string | undefined): EmailProviderName | null => {
  const value = raw?.trim().toLowerCase();
  if (!value) return EmailProviderName.None;
  if (value === EmailProviderName.None) return EmailProviderName.None;
  if (value === EmailProviderName.Log) return EmailProviderName.Log;
  if (value === EmailProviderName.Http) return EmailProviderName.Http;
  return null;
};

export const maskEmailDomain = (address: string) => {
  const domain = address.slice(address.lastIndexOf("@") + 1).trim();
  const labels = domain.split(".");
  const tld = labels.length > 1 ? (labels[labels.length - 1] ?? "") : "";
  const first = domain.slice(0, 1);
  if (!first || !tld) return "***";
  return `${first}***.${tld}`;
};
