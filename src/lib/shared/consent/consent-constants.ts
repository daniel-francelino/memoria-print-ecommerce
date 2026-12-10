import type { ValueOf } from "@/lib/shared/enums";

export const CONSENT_COOKIE_NAME = "mp_consent";
export const CONSENT_POLICY_VERSION = 1;
export const CONSENT_COOKIE_MAX_AGE_SECONDS = 15552000;
export const CLIENT_EVENT_RULE_VERSION = 1;

export const ConsentStatus = {
  Granted: "granted",
  Denied: "denied",
} as const;
export type ConsentStatus = ValueOf<typeof ConsentStatus>;

export const ClientEvent = {
  ProductView: "product_view",
  CollectionView: "collection_view",
  AddToBagClick: "add_to_bag_click",
  BagView: "bag_view",
} as const;
export type ClientEvent = ValueOf<typeof ClientEvent>;

export const ClientEventOrigin = {
  ProductPage: "product_page",
  Card: "card",
} as const;
export type ClientEventOrigin = ValueOf<typeof ClientEventOrigin>;
