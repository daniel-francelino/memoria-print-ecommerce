import { z } from "zod";
import {
  POD_EVIDENCE_MAX,
  POD_PRODUCT_UID_MAX,
  POD_QUOTE_MAX_COUNTRIES,
  POD_QUOTE_REF_MAX,
  POD_REGION_MAX,
  POD_SHIPMENT_METHOD_MAX,
  PodDestinationStatus,
  PodLinkStatus,
} from "@/lib/erp/pod/types";

const uuid = z.string().uuid();
const countryCode = z.string().regex(/^[A-Z]{2}$/);
const cents = z.number().int().min(0).nullable();
const days = z.number().int().min(0).nullable();

export const podLinkVariantInput = z.object({
  variantId: uuid,
  provider: z.string().regex(/^[a-z][a-z0-9_]{1,29}$/),
  productUid: z.string().trim().min(1).max(POD_PRODUCT_UID_MAX),
  spec: z.record(z.unknown()),
  version: z.number().int().min(1).nullable(),
});
export type PodLinkVariantInput = z.infer<typeof podLinkVariantInput>;

export const podInspectProductInput = z.object({
  provider: z.string().regex(/^[a-z][a-z0-9_]{1,29}$/),
  productUid: z.string().trim().min(1).max(POD_PRODUCT_UID_MAX),
});
export type PodInspectProductInput = z.infer<typeof podInspectProductInput>;

export const podSuggestProductInput = z.object({
  variantId: uuid,
  provider: z.string().regex(/^[a-z][a-z0-9_]{1,29}$/),
});
export type PodSuggestProductInput = z.infer<typeof podSuggestProductInput>;

export const podGroupLinkInput = z.object({
  productId: uuid,
  provider: z.string().regex(/^[a-z][a-z0-9_]{1,29}$/),
});
export type PodGroupLinkInput = z.infer<typeof podGroupLinkInput>;

export const podLinkStatusInput = z.object({
  linkId: uuid,
  status: z.nativeEnum(PodLinkStatus),
  version: z.number().int().min(1).nullable(),
});
export type PodLinkStatusInput = z.infer<typeof podLinkStatusInput>;

export const podDestinationInput = z
  .object({
    linkId: uuid,
    country: countryCode,
    status: z.nativeEnum(PodDestinationStatus),
    fulfillmentCountry: countryCode.nullable(),
    evidence: z.string().trim().max(POD_EVIDENCE_MAX).nullable(),
    version: z.number().int().min(1).nullable(),
  })
  .refine(
    (value) =>
      value.status !== PodDestinationStatus.Verified || (value.evidence ?? "").trim().length > 0,
    { path: ["evidence"] },
  );
export type PodDestinationInput = z.infer<typeof podDestinationInput>;

export const podQuoteInput = z
  .object({
    variantId: uuid,
    provider: z.string().regex(/^[a-z][a-z0-9_]{1,29}$/),
    country: countryCode,
    region: z.string().trim().min(1).max(POD_REGION_MAX).nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    productCents: cents,
    shippingCents: cents,
    shipmentMethod: z.string().trim().min(1).max(POD_SHIPMENT_METHOD_MAX).nullable(),
    etaMinDays: days,
    etaMaxDays: days,
    quoteRef: z.string().trim().min(1).max(POD_QUOTE_REF_MAX).nullable(),
    validUntil: z.string().datetime({ offset: true }).nullable(),
  })
  .refine(
    (value) =>
      value.etaMinDays === null ||
      value.etaMaxDays === null ||
      value.etaMinDays <= value.etaMaxDays,
    { path: ["etaMaxDays"] },
  );
export type PodQuoteInput = z.infer<typeof podQuoteInput>;

export const podVariantRefInput = z.object({ variantId: uuid });
export type PodVariantRefInput = z.infer<typeof podVariantRefInput>;

export const podRefreshQuotesInput = z.object({
  variantId: uuid,
  countries: z.array(countryCode).min(1).max(POD_QUOTE_MAX_COUNTRIES).optional(),
  force: z.boolean().optional(),
});
export type PodRefreshQuotesInput = z.infer<typeof podRefreshQuotesInput>;
