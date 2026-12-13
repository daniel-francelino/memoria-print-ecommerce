export const STRIPE_API_BASE_URL = "https://api.stripe.com";
export const STRIPE_CHECKOUT_SESSIONS_PATH = "/v1/checkout/sessions";
export const STRIPE_EXPIRE_SESSION_PATH = "/v1/checkout/sessions/{id}/expire";
export const STRIPE_REFUNDS_PATH = "/v1/refunds";
export const STRIPE_REFUND_LIST_LIMIT = 100;
export const STRIPE_PAYMENT_INTENTS_PATH = "/v1/payment_intents";
export const STRIPE_DISPUTES_PATH = "/v1/disputes";
export const STRIPE_EXPAND_FIELD = "expand[]";
export const STRIPE_EXPAND_CHARGE_BALANCE = "latest_charge.balance_transaction";
export const STRIPE_EXPAND_BALANCE = "balance_transaction";
export const STRIPE_API_VERSION = "2026-11-18.endive";
export const STRIPE_VERSION_HEADER = "Stripe-Version";
export const STRIPE_IDEMPOTENCY_HEADER = "Idempotency-Key";
export const STRIPE_DEFAULT_TIMEOUT_MS = 20_000;
export const STRIPE_KEY_LIVE_PREFIX = "rk_live_";
export const STRIPE_KEY_TEST_PREFIXES: readonly string[] = ["rk_test_", "sk_test_"];
export const STRIPE_MIN_KEY_LENGTH = 20;
export const STRIPE_MAX_IDEMPOTENCY_KEY_LENGTH = 255;
export const STRIPE_MIN_SESSION_LIFETIME_MS = 30 * 60 * 1000;
export const STRIPE_MAX_SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const STRIPE_MAX_PRODUCT_NAME_LENGTH = 250;
export const STRIPE_MAX_REFERENCE_ID_LENGTH = 100;
export const STRIPE_MAX_EMAIL_LENGTH = 254;
export const STRIPE_MAX_LINES = 50;
export const STRIPE_ALLOWED_PAYMENT_METHODS_FIELD = "allowed_payment_method_types";
export const STRIPE_CHECKOUT_LOCALES: ReadonlySet<string> = new Set([
  "auto",
  "bg",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "en-GB",
  "es",
  "es-419",
  "et",
  "fi",
  "fil",
  "fr",
  "fr-CA",
  "hr",
  "hu",
  "id",
  "it",
  "ja",
  "ko",
  "lt",
  "lv",
  "ms",
  "mt",
  "nb",
  "nl",
  "pl",
  "pt",
  "pt-BR",
  "ro",
  "ru",
  "sk",
  "sl",
  "sv",
  "th",
  "tr",
  "vi",
  "zh",
  "zh-HK",
  "zh-TW",
]);
