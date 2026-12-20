import { resolveBaseUrl } from "@/lib/shared/site-url";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;

const readSiteUrlEnv = (): string | undefined => {
  const value = typeof process !== "undefined" ? process.env[SITE_URL_ENV] : undefined;
  return value && value.trim() !== "" ? value.trim() : undefined;
};

export const getSiteBase = (): string => resolveBaseUrl(readSiteUrlEnv(), IS_PROD);
