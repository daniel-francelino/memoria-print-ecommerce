export type PodAddress = {
  name?: string;
  email?: string;
  country: string;
  postalCode?: string;
  region?: string;
  city?: string;
  addressLine1?: string;
};

export type PodFileSpec = {
  url: string;
  type: string;
};

export type PodProduct = {
  productUid: string;
  title: string | null;
  details: unknown;
};

export type PodQuoteItem = {
  productUid: string;
  quantity: number;
};

export type PodQuoteInput = {
  items: PodQuoteItem[];
  shipTo: PodAddress;
  currency: string;
};

export const PodQuoteConfidence = {
  Confirmed: "confirmed",
  Unconfirmed: "unconfirmed",
} as const;

export type PodQuoteConfidence = (typeof PodQuoteConfidence)[keyof typeof PodQuoteConfidence];

export type PodQuote = {
  quoteRef: string | null;
  groupIndex: number;
  shipmentMethodUid: string;
  itemsCents: number | null;
  shippingCents: number | null;
  priceCents: number;
  currency: string;
  minDeliveryDays: number | null;
  maxDeliveryDays: number | null;
  validUntil: string;
  confidence: PodQuoteConfidence;
  unconfirmedReasons: string[];
  details: unknown;
};

export type PodRecipient = {
  name: string;
  email: string;
  phone?: string;
  country: string;
  postalCode: string;
  region?: string;
  city: string;
  addressLine1: string;
  addressLine2?: string;
};

export type PodOrderItemInput = {
  itemReferenceId: string;
  productUid: string;
  quantity: number;
  files: PodFileSpec[];
};

export type PodOrderInput = {
  referenceId: string;
  customerReferenceId: string;
  currency: string;
  shipmentMethodUid: string;
  recipient: PodRecipient;
  items: PodOrderItemInput[];
};

export const PodOrderStatus = {
  Created: "created",
  Passed: "passed",
  Failed: "failed",
  Canceled: "canceled",
  Printed: "printed",
  Shipped: "shipped",
  Delivered: "delivered",
  OnHold: "on_hold",
  InProduction: "in_production",
  Draft: "draft",
  Uploading: "uploading",
  Unknown: "unknown",
} as const;

export type PodOrderStatus = (typeof PodOrderStatus)[keyof typeof PodOrderStatus];

export type PodOrder = {
  externalId: string;
  referenceId: string;
  status: PodOrderStatus;
  details: unknown;
};

export type PodCreateOrderResult =
  | { kind: "created"; order: PodOrder }
  | { kind: "unknown_outcome"; referenceId: string; reason: string };

export const PodLookupKind = {
  Found: "found",
  NoneConfirmed: "none_confirmed",
  Inconclusive: "inconclusive",
} as const;

export type PodLookupKind = (typeof PodLookupKind)[keyof typeof PodLookupKind];

export type PodReferenceLookup =
  | { kind: "found"; order: PodOrder }
  | { kind: "none_confirmed" }
  | { kind: "inconclusive"; reason: string };
