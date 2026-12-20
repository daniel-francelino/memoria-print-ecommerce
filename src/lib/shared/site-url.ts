import { SITE_URL } from "@/lib/shared/contact";

const HTTP_PROTOCOL = "http:";
const HTTPS_PROTOCOL = "https:";
const TRAILING_SLASHES = /\/+$/;

const originOf = (candidate: string | undefined, allowHttp: boolean): string | null => {
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol === HTTPS_PROTOCOL || (allowHttp && url.protocol === HTTP_PROTOCOL)) {
      return url.origin;
    }
    return null;
  } catch {
    return null;
  }
};

export const resolveBaseUrl = (
  configured: string | undefined,
  isProd: boolean,
  fallback: string = SITE_URL,
): string =>
  originOf(configured, !isProd) ??
  originOf(fallback, true) ??
  fallback.replace(TRAILING_SLASHES, "");
