export const VisitorGroup = {
  Person: "person",
  Robot: "robot",
  AiOnRequest: "ai_on_request",
} as const;
export type VisitorGroup = (typeof VisitorGroup)[keyof typeof VisitorGroup];

export const CountryBucket = {
  Unknown: "XX",
  Tor: "T1",
  Missing: "ZZ",
} as const;
export type CountryBucket = (typeof CountryBucket)[keyof typeof CountryBucket];

export const TOP_COUNTRIES_LIMIT = 10;
export const PER_100 = 100;
export const PER_100_DIGITS_FACTOR = 10;
export const COUNTRY_LOCALE = "pt-BR";
export const COUNTRY_DISPLAY_TYPE = "region";
export const ALL_COUNTRIES_VALUE = "all";
