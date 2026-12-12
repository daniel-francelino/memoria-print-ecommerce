import { isRegionRequired } from "@/lib/shared/address/recipient-rules";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import {
  GELATO_CORRELATION_TAG_PREFIX,
  GELATO_ORDER_TYPE,
  GELATO_SALES_CHANNEL_WEB,
  GELATO_QUOTE_TTL_MS,
  GELATO_TWO_DECIMAL_CURRENCIES,
  MINOR_UNIT_EXPONENT,
} from "@/lib/shared/pod/gelato/endpoints";
import {
  GELATO_QUOTE_CONTRACT_REASON,
  GELATO_QUOTE_COUNTRY_LEVEL_REASON,
  GelatoUnconfirmed,
} from "@/lib/shared/pod/gelato/unconfirmed";
import {
  gelatoPlaceholderSchema,
  gelatoStoreVariantSchema,
  gelatoTemplateOptionSchema,
  gelatoTemplateVariantSchema,
  type GelatoOrder,
  type GelatoProduct,
  type GelatoQuoteResponse,
  type GelatoStoreProduct,
  type GelatoTemplate,
} from "@/lib/shared/pod/gelato/schemas";
import {
  PodOrderStatus,
  PodQuoteConfidence,
  PodStockStatus,
  PodStoreConnection,
  PodStoreProductStatus,
} from "@/lib/shared/pod/types";
import type {
  PodOrder,
  PodOrderInput,
  PodRecipient,
  PodProduct,
  PodQuote,
  PodQuoteInput,
  PodStoreCreateInput,
  PodStoreProduct,
  PodStoreUpdateInput,
  PodStoreVariant,
  PodTemplate,
  PodTemplatePlaceholder,
  PodTemplateVariant,
} from "@/lib/shared/pod/types";

export function toCents(amount: number): number {
  return Math.round(Number((amount * 10 ** MINOR_UNIT_EXPONENT).toFixed(6)));
}

export function assertSupportedCurrency(currency: string): string {
  const code = currency.toUpperCase();
  if (!GELATO_TWO_DECIMAL_CURRENCIES.includes(code)) {
    throw new PodError(PodErrorCode.InvalidRequest);
  }
  return code;
}

function isCompleteQuoteRecipient(shipTo: PodQuoteInput["shipTo"]): boolean {
  return Boolean(
    shipTo.firstName &&
    shipTo.lastName &&
    shipTo.email &&
    shipTo.postalCode &&
    shipTo.city &&
    shipTo.addressLine1 &&
    (!isRegionRequired(shipTo.country) || shipTo.region),
  );
}

function buildQuoteRecipient(shipTo: PodQuoteInput["shipTo"]) {
  if (GelatoUnconfirmed.QuoteRequiresFullRecipient && !isCompleteQuoteRecipient(shipTo)) {
    throw new PodError(PodErrorCode.InvalidRequest);
  }
  return {
    ...(shipTo.firstName ? { firstName: shipTo.firstName } : {}),
    ...(shipTo.lastName ? { lastName: shipTo.lastName } : {}),
    ...(shipTo.email ? { email: shipTo.email } : {}),
    country: shipTo.country,
    ...(shipTo.postalCode ? { postCode: shipTo.postalCode } : {}),
    ...(shipTo.region ? { state: shipTo.region } : {}),
    ...(shipTo.city ? { city: shipTo.city } : {}),
    ...(shipTo.addressLine1 ? { addressLine1: shipTo.addressLine1 } : {}),
  };
}

export const quoteItemReference = (index: number) => `item-${index + 1}`;

export function buildQuoteRequest(input: PodQuoteInput) {
  return {
    orderReferenceId: "quote",
    customerReferenceId: "quote",
    currency: input.currency,
    allowMultipleQuotes: true,
    recipient: buildQuoteRecipient(input.shipTo),
    products: input.items.map((item, index) => ({
      itemReferenceId: quoteItemReference(index),
      productUid: item.productUid,
      quantity: item.quantity,
    })),
  };
}

export function quoteUnconfirmedReasons(shipTo: PodQuoteInput["shipTo"]): string[] {
  const reasons: string[] = [];
  if (!GelatoUnconfirmed.QuoteContract) reasons.push(GELATO_QUOTE_CONTRACT_REASON);
  if (!isCompleteQuoteRecipient(shipTo)) reasons.push(GELATO_QUOTE_COUNTRY_LEVEL_REASON);
  return reasons;
}

function itemCostsOf(
  products: GelatoQuoteResponse["quotes"][number]["products"],
): Record<string, number> | null {
  if (!products || products.length === 0) return null;
  const costs: Record<string, number> = {};
  for (const product of products) {
    if (!product.itemReferenceId || product.itemReferenceId in costs) return null;
    costs[product.itemReferenceId] = toCents(product.price);
  }
  return costs;
}

export function mapQuoteResponse(
  response: GelatoQuoteResponse,
  currency: string,
  startedAt: Date,
  shipTo: PodQuoteInput["shipTo"],
): PodQuote[] {
  const unconfirmedReasons = quoteUnconfirmedReasons(shipTo);
  const validUntil = new Date(startedAt.getTime() + GELATO_QUOTE_TTL_MS).toISOString();
  const quotes: PodQuote[] = [];
  response.quotes.forEach((group, groupIndex) => {
    const itemsCents = group.products
      ? group.products.reduce((sum, product) => sum + toCents(product.price), 0)
      : null;
    const itemCostsCents = itemCostsOf(group.products);
    const discarded = group.shipmentMethods.filter((method) => !method.shipmentMethodUid).length;
    for (const method of group.shipmentMethods) {
      if (!method.shipmentMethodUid) continue;
      if (method.currency.toUpperCase() !== currency) {
        throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      }
      const methodCents = toCents(method.price);
      quotes.push({
        quoteRef: group.id ?? null,
        groupIndex,
        itemReferenceIds: group.itemReferenceIds ?? null,
        shipmentMethodUid: method.shipmentMethodUid,
        itemsCents,
        itemCostsCents,
        shippingCents: itemsCents === null ? null : methodCents,
        priceCents: itemsCents === null ? methodCents : itemsCents + methodCents,
        currency,
        minDeliveryDays: method.minDeliveryDays ?? null,
        maxDeliveryDays: method.maxDeliveryDays ?? null,
        validUntil,
        confidence:
          unconfirmedReasons.length > 0
            ? PodQuoteConfidence.Unconfirmed
            : PodQuoteConfidence.Confirmed,
        unconfirmedReasons,
        details: { method, discardedWithoutUid: discarded },
      });
    }
  });
  return quotes;
}

function recipientNamesOf(recipient: PodRecipient) {
  return recipient.firstName && recipient.lastName
    ? { firstName: recipient.firstName, lastName: recipient.lastName }
    : splitName(recipient.name);
}

export function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/);
  const lastName = parts.length > 1 ? (parts.pop() ?? "") : "";
  return { firstName: parts.join(" "), lastName };
}

export function buildOrderRequest(input: PodOrderInput) {
  return {
    orderType: GELATO_ORDER_TYPE,
    orderReferenceId: input.referenceId,
    customerReferenceId: input.customerReferenceId,
    currency: input.currency,
    shipmentMethodUid: input.shipmentMethodUid,
    shippingAddress: {
      ...recipientNamesOf(input.recipient),
      email: input.recipient.email,
      phone: input.recipient.phone,
      country: input.recipient.country,
      postCode: input.recipient.postalCode,
      state: input.recipient.region,
      city: input.recipient.city,
      addressLine1: input.recipient.addressLine1,
      addressLine2: input.recipient.addressLine2,
    },
    items: input.items.map((item) => ({
      itemReferenceId: item.itemReferenceId,
      productUid: item.productUid,
      quantity: item.quantity,
      files: item.files.map((file) => ({ type: file.type, url: file.url })),
    })),
  };
}

const ORDER_STATUSES: ReadonlySet<string> = new Set(Object.values(PodOrderStatus));

export function mapOrderStatus(raw: string | undefined): PodOrderStatus {
  const value = raw?.toLowerCase();
  if (value && ORDER_STATUSES.has(value)) return value as PodOrderStatus;
  return PodOrderStatus.Unknown;
}

export function mapOrder(order: GelatoOrder): PodOrder {
  return {
    externalId: order.id,
    referenceId: order.orderReferenceId,
    status: mapOrderStatus(order.fulfillmentStatus ?? order.status),
    details: order,
  };
}

const REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function assertValidOrderInput(input: PodOrderInput): string {
  const currency = assertSupportedCurrency(input.currency);
  const valid =
    REFERENCE_PATTERN.test(input.referenceId) &&
    input.shipmentMethodUid.length > 0 &&
    input.items.length > 0 &&
    input.items.every(
      (item) =>
        REFERENCE_PATTERN.test(item.itemReferenceId) &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1 &&
        item.files.length > 0 &&
        item.files.every((file) => isHttpsUrl(file.url)),
    );
  if (!valid) throw new PodError(PodErrorCode.InvalidRequest);
  return currency;
}

const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const ORIENTATION_ATTRIBUTE = "Orientation";
const WIDTH_DIMENSION = "Width";
const HEIGHT_DIMENSION = "Height";
const MILLIMETER_UNIT = "mm";

function normalizeCountries(values: string[]): string[] {
  const codes = values
    .map((value) => value.trim().toUpperCase())
    .filter((value) => COUNTRY_PATTERN.test(value));
  return [...new Set(codes)].sort();
}

function readDimensionMm(dimensions: NonNullable<GelatoProduct["dimensions"]>, key: string) {
  const entry = dimensions[key];
  if (!entry || entry.measureUnit.toLowerCase() !== MILLIMETER_UNIT || entry.value <= 0)
    return null;
  return entry.value;
}

function stringAttributes(source: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string") result[key] = value;
  }
  return result;
}

export function mapProduct(product: GelatoProduct): PodProduct {
  const mapped: PodProduct = {
    productUid: product.productUid,
    title: product.title ?? null,
    details: product,
  };
  if (product.attributes) {
    const attributes = stringAttributes(product.attributes);
    mapped.attributes = attributes;
  }
  const orientation = mapped.attributes?.[ORIENTATION_ATTRIBUTE];
  if (orientation) mapped.orientation = orientation;
  if (product.dimensions) {
    mapped.dimensionsMm = {
      widthMm: readDimensionMm(product.dimensions, WIDTH_DIMENSION),
      heightMm: readDimensionMm(product.dimensions, HEIGHT_DIMENSION),
    };
  }
  if (product.supportedCountries) {
    mapped.supportedCountries = normalizeCountries(product.supportedCountries);
  }
  if (product.notSupportedCountries) {
    mapped.notSupportedCountries = normalizeCountries(product.notSupportedCountries);
  }
  if (product.isStockable !== undefined) mapped.isStockable = product.isStockable;
  return mapped;
}

const STOCK_STATUSES: Readonly<Record<string, PodStockStatus>> = {
  "in-stock": PodStockStatus.InStock,
  "out-of-stock-replenishable": PodStockStatus.OutOfStockReplenishable,
  "out-of-stock": PodStockStatus.OutOfStock,
  "non-stockable": PodStockStatus.NonStockable,
  "not-supported": PodStockStatus.NotSupported,
};

export function mapRegionStatus(raw: string): PodStockStatus {
  return STOCK_STATUSES[raw.trim().toLowerCase()] ?? PodStockStatus.Unknown;
}

const STORE_STATUS_MAP: Readonly<Record<string, PodStoreProductStatus>> = {
  [PodStoreProductStatus.Created]: PodStoreProductStatus.Created,
  [PodStoreProductStatus.PublishingQueued]: PodStoreProductStatus.PublishingQueued,
  [PodStoreProductStatus.Publishing]: PodStoreProductStatus.Publishing,
  [PodStoreProductStatus.PublishingError]: PodStoreProductStatus.PublishingError,
  [PodStoreProductStatus.ReviewFailed]: PodStoreProductStatus.ReviewFailed,
  [PodStoreProductStatus.Active]: PodStoreProductStatus.Active,
};

const STORE_CONNECTION_MAP: Readonly<Record<string, PodStoreConnection>> = {
  [PodStoreConnection.Created]: PodStoreConnection.Created,
  [PodStoreConnection.Connected]: PodStoreConnection.Connected,
  [PodStoreConnection.NotConnected]: PodStoreConnection.NotConnected,
  [PodStoreConnection.Ignored]: PodStoreConnection.Ignored,
};

const READ_ONLY_PRODUCT_KEYS: readonly string[] = [
  "id",
  "storeId",
  "status",
  "previewUrl",
  "externalPreviewUrl",
  "externalThumbnailUrl",
  "publishingErrorCode",
  "publishedAt",
  "createdAt",
  "updatedAt",
  "variants",
];

export function mapStoreStatus(raw: string | undefined): PodStoreProductStatus {
  return (
    (raw !== undefined ? STORE_STATUS_MAP[raw.toLowerCase()] : undefined) ??
    PodStoreProductStatus.Unknown
  );
}

export function mapStoreConnection(raw: string | undefined): PodStoreConnection {
  return (
    (raw !== undefined ? STORE_CONNECTION_MAP[raw.toLowerCase()] : undefined) ??
    PodStoreConnection.Unknown
  );
}

function mapTemplatePlaceholders(items: unknown[] | undefined): PodTemplatePlaceholder[] {
  const result: PodTemplatePlaceholder[] = [];
  for (const item of items ?? []) {
    const parsed = gelatoPlaceholderSchema.safeParse(item);
    if (!parsed.success) continue;
    result.push({
      name: parsed.data.name,
      printArea: parsed.data.printArea ?? null,
      widthMm: parsed.data.width,
      heightMm: parsed.data.height,
    });
  }
  return result;
}

function mapTemplateVariant(raw: unknown): PodTemplateVariant | null {
  const parsed = gelatoTemplateVariantSchema.safeParse(raw);
  if (!parsed.success) return null;
  const options = (parsed.data.variantOptions ?? []).flatMap((option) => {
    const item = gelatoTemplateOptionSchema.safeParse(option);
    return item.success ? [{ name: item.data.name, value: item.data.value }] : [];
  });
  return {
    id: parsed.data.id,
    title: parsed.data.title ?? "",
    productUid: parsed.data.productUid,
    options,
    imagePlaceholders: mapTemplatePlaceholders(parsed.data.imagePlaceholders),
  };
}

export function mapTemplate(template: GelatoTemplate): PodTemplate {
  const variants: PodTemplateVariant[] = [];
  for (const raw of template.variants ?? []) {
    const variant = mapTemplateVariant(raw);
    if (variant) variants.push(variant);
  }
  return {
    id: template.id,
    name: template.templateName ?? "",
    title: template.title ?? "",
    variants,
  };
}

function mapStoreVariants(items: unknown[] | undefined): PodStoreVariant[] {
  const result: PodStoreVariant[] = [];
  for (const raw of items ?? []) {
    const parsed = gelatoStoreVariantSchema.safeParse(raw);
    if (!parsed.success) continue;
    result.push({
      id: parsed.data.id,
      title: parsed.data.title ?? "",
      productUid: parsed.data.productUid ?? "",
      connection: mapStoreConnection(parsed.data.connectionStatus),
      externalId: parsed.data.externalId ?? null,
    });
  }
  return result;
}

export function mapStoreProduct(product: GelatoStoreProduct): PodStoreProduct {
  return {
    id: product.id,
    storeId: product.storeId ?? "",
    externalId: product.externalId ?? null,
    title: product.title ?? "",
    descriptionHtml: product.description ?? "",
    status: mapStoreStatus(product.status),
    publishingErrorCode: product.publishingErrorCode ?? null,
    tags: storeProductTags(product),
    variants: mapStoreVariants(product.variants),
    updatedAt: product.updatedAt ?? null,
  };
}

export function storeProductTags(product: Pick<GelatoStoreProduct, "tags">): string[] {
  return (product.tags ?? []).filter((tag): tag is string => typeof tag === "string");
}

export function buildCreateFromTemplateRequest(input: PodStoreCreateInput) {
  return {
    templateId: input.templateId,
    title: input.title,
    description: input.descriptionHtml,
    tags: input.tags,
    publishProduct: false,
    isVisibleInTheOnlineStore: false,
    salesChannels: [GELATO_SALES_CHANNEL_WEB],
    variants: input.variants.map((variant) => ({
      templateVariantId: variant.templateVariantId,
      imagePlaceholders: variant.placeholders.map((placeholder) => ({
        name: placeholder.name,
        fileUrl: placeholder.fileUrl,
      })),
    })),
  };
}

export function buildUpdateBody(
  current: GelatoStoreProduct,
  patch: PodStoreUpdateInput,
): Record<string, unknown> {
  const body: Record<string, unknown> = { ...current };
  for (const key of READ_ONLY_PRODUCT_KEYS) delete body[key];
  for (const [key, value] of Object.entries(body)) {
    if (value === null || value === undefined) delete body[key];
  }
  const correlation = storeProductTags(current).filter((tag) =>
    tag.startsWith(GELATO_CORRELATION_TAG_PREFIX),
  );
  return {
    ...body,
    title: patch.title,
    description: patch.descriptionHtml,
    tags: [...new Set([...patch.tags, ...correlation])],
  };
}
