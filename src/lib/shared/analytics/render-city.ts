import { CITY_MAX_LENGTH, RenderCityBucket } from "./render-constants";

const WHITESPACE_RUN = /\s+/g;
const ALLOWED_CITY = /^[\p{L}\p{M}][\p{L}\p{M} '.-]*$/u;
const COMPOSED_FORM = "NFC";
const SINGLE_SPACE = " ";

export const classifyCity = (raw: unknown): string => {
  if (typeof raw !== "string") return RenderCityBucket.Unknown;
  const value = raw.replace(WHITESPACE_RUN, SINGLE_SPACE).trim().normalize(COMPOSED_FORM);
  if (value === "" || [...value].length > CITY_MAX_LENGTH) return RenderCityBucket.Unknown;
  return ALLOWED_CITY.test(value) ? value : RenderCityBucket.Unknown;
};

const cfObjectOf = (request: Request): object | null => {
  const cf: unknown = Reflect.get(request, "cf");
  return typeof cf === "object" && cf !== null ? cf : null;
};

const cityFromCf = (request: Request): unknown => {
  const cf = cfObjectOf(request);
  return cf === null ? undefined : Reflect.get(cf, "city");
};

const VERCEL_COUNTRY_HEADER = "x-vercel-ip-country";
const VERCEL_CITY_HEADER = "x-vercel-ip-city";

const decodedOf = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
};

export const countryFromPlatform = (request: Request): string | null => {
  const fromVercel = request.headers.get(VERCEL_COUNTRY_HEADER);
  if (fromVercel !== null) return fromVercel;
  const cf = cfObjectOf(request);
  const country = cf === null ? undefined : Reflect.get(cf, "country");
  return typeof country === "string" ? country : null;
};

const cityFromVercel = (request: Request): string => {
  const raw = request.headers.get(VERCEL_CITY_HEADER);
  return raw === null ? "" : decodedOf(raw);
};

export const cityOfRequest = (request: Request): string => {
  const fromCf = cityFromCf(request);
  if (typeof fromCf === "string" && fromCf.trim() !== "") return fromCf;
  const fromVercel = cityFromVercel(request);
  return fromVercel.trim() !== "" ? fromVercel : RenderCityBucket.Unknown;
};
