import { ACCOUNT_SETTINGS_PATH } from "@/lib/site/shop/account/account-paths";

export const ACCOUNT_SESSIONS_PATH = `${ACCOUNT_SETTINGS_PATH}/sessions`;
export const ACCOUNT_EMAIL_PATH = `${ACCOUNT_SETTINGS_PATH}/email`;
export const ACCOUNT_DELETE_PATH = `${ACCOUNT_SETTINGS_PATH}/delete`;

export const ACCOUNT_PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
} as const;

export const ACCOUNT_ROBOTS_NOINDEX = "noindex";

export const AccountQuery = {
  Sessions: "account-sessions",
  SecurityEvents: "account-security-events",
} as const;
