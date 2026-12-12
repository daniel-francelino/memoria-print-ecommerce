export type PodAddress = {
  firstName?: string;
  lastName?: string;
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

export type PodDimensionsMm = {
  widthMm: number | null;
  heightMm: number | null;
};

export type PodProduct = {
  productUid: string;
  title: string | null;
  details: unknown;
  dimensionsMm?: PodDimensionsMm;
  orientation?: string;
  attributes?: Record<string, string>;
  supportedCountries?: string[];
  notSupportedCountries?: string[];
  isStockable?: boolean;
};

export type PodProductSearchInput = {
  catalogUid: string;
  attributeFilters: Record<string, string[]>;
  limit?: number;
};

export const PodStockStatus = {
  InStock: "in_stock",
  OutOfStockReplenishable: "out_of_stock_replenishable",
  OutOfStock: "out_of_stock",
  NonStockable: "non_stockable",
  NotSupported: "not_supported",
  Unknown: "unknown",
} as const;

export type PodStockStatus = (typeof PodStockStatus)[keyof typeof PodStockStatus];

export type PodRegionStock = {
  regionUid: string;
  status: PodStockStatus;
  replenishmentDate: string | null;
};

export type PodProductAvailability = {
  productUid: string;
  regions: PodRegionStock[];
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
  itemReferenceIds?: string[] | null;
  shipmentMethodUid: string;
  itemsCents: number | null;
  itemCostsCents?: Record<string, number> | null;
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
  firstName?: string;
  lastName?: string;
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

export const PodStoreProductStatus = {
  Created: "created",
  PublishingQueued: "publishing_queued",
  Publishing: "publishing",
  PublishingError: "publishing_error",
  ReviewFailed: "review_failed",
  Active: "active",
  Unknown: "unknown",
} as const;

export type PodStoreProductStatus =
  (typeof PodStoreProductStatus)[keyof typeof PodStoreProductStatus];

export const PodStoreConnection = {
  Created: "created",
  Connected: "connected",
  NotConnected: "not_connected",
  Ignored: "ignored",
  Unknown: "unknown",
} as const;

export type PodStoreConnection = (typeof PodStoreConnection)[keyof typeof PodStoreConnection];

export type PodTemplatePlaceholder = {
  name: string;
  printArea: string | null;
  widthMm: number;
  heightMm: number;
};

export type PodTemplateOption = { name: string; value: string };

export type PodTemplateVariant = {
  id: string;
  title: string;
  productUid: string;
  options: PodTemplateOption[];
  imagePlaceholders: PodTemplatePlaceholder[];
};

export type PodTemplate = {
  id: string;
  name: string;
  title: string;
  variants: PodTemplateVariant[];
};

export type PodStoreVariant = {
  id: string;
  title: string;
  productUid: string;
  connection: PodStoreConnection;
  externalId: string | null;
};

export type PodStoreProduct = {
  id: string;
  storeId: string;
  externalId: string | null;
  title: string;
  descriptionHtml: string;
  status: PodStoreProductStatus;
  publishingErrorCode: string | null;
  tags: string[];
  variants: PodStoreVariant[];
  updatedAt: string | null;
};

export type PodStoreCreateVariantInput = {
  templateVariantId: string;
  placeholders: { name: string; fileUrl: string }[];
};

export type PodStoreCreateInput = {
  templateId: string;
  title: string;
  descriptionHtml: string;
  tags: string[];
  variants: PodStoreCreateVariantInput[];
};

export type PodStoreUpdateInput = {
  title: string;
  descriptionHtml: string;
  tags: string[];
};

export type PodStorePublishOptions = { visible: boolean };

export type PodStoreCreateResult =
  { kind: "created"; product: PodStoreProduct } | { kind: "unknown_outcome"; reason: string };

export type PodStoreLookup =
  | { kind: "found"; product: PodStoreProduct }
  | { kind: "none_confirmed" }
  | { kind: "inconclusive"; reason: string };

export type PodStoreDeleteResult =
  { kind: "deleted" } | { kind: "pending" } | { kind: "not_applied"; reason: string };
