export const ECB_SOURCE_CODE = "ecb";
export const ECB_BASE_CURRENCY = "EUR";
export const ECB_DAILY_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
export const ECB_DEFAULT_TIMEOUT_MS = 10_000;
export const ECB_MAX_BODY_CHARS = 200_000;
export const ECB_AS_OF_SUFFIX = "T00:00:00.000Z";
export const ECB_TIME_PATTERN = /<Cube\s+time\s*=\s*['"]([^'"]*)['"]\s*>/g;
export const ECB_RATE_PATTERN =
  /<Cube\s+currency\s*=\s*['"]([^'"]*)['"]\s+rate\s*=\s*['"]([^'"]*)['"]\s*\/>/g;
export const ECB_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const ECB_CURRENCY_PATTERN = /^[A-Z]{3}$/;
export const ECB_DECIMAL_PATTERN = /^(\d{1,9})(?:\.(\d{1,12}))?$/;
