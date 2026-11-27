export type PodAddress = {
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
  details: unknown;
};
