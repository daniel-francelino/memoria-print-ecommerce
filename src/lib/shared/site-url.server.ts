import { resolveBaseUrl } from "@/lib/shared/site-url";
import { readProcessEnv } from "@/lib/shared/supabase/service.server";

const SITE_URL_ENV = "SITE_URL";
const IS_PROD = import.meta.env.PROD;

export const getSiteBase = (): string => resolveBaseUrl(readProcessEnv(SITE_URL_ENV), IS_PROD);
