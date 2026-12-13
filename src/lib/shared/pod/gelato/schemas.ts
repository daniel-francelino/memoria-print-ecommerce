import { z } from "zod";

const tolerant = <T extends z.ZodTypeAny>(schema: T) => schema.optional().catch(undefined);

const measureSchema = z
  .object({ value: z.number().finite(), measureUnit: z.string() })
  .passthrough();

export const gelatoProductSchema = z
  .object({
    productUid: z.string().min(1),
    title: z.string().optional(),
    attributes: tolerant(z.record(z.unknown())),
    dimensions: tolerant(z.record(tolerant(measureSchema))),
    supportedCountries: tolerant(z.array(z.string())),
    notSupportedCountries: tolerant(z.array(z.string())),
    isStockable: tolerant(z.boolean()),
  })
  .passthrough();

export const gelatoProductSearchSchema = z.object({ products: z.array(z.unknown()) }).passthrough();

export const gelatoAvailabilityResponseSchema = z
  .object({ productsAvailability: z.array(z.unknown()) })
  .passthrough();

export const gelatoProductAvailabilitySchema = z
  .object({
    productUid: z.string().min(1),
    availability: z.array(z.unknown()),
  })
  .passthrough();

export const gelatoRegionAvailabilitySchema = z
  .object({
    stockRegionUid: z.string().min(1),
    status: z.string(),
    replenishmentDate: z.string().nullable().optional().catch(undefined),
  })
  .passthrough();

const shipmentMethodSchema = z
  .object({
    shipmentMethodUid: z.string().min(1).optional(),
    price: z.number().nonnegative().finite(),
    currency: z.string().length(3),
    minDeliveryDays: z.number().int().nonnegative().optional(),
    maxDeliveryDays: z.number().int().nonnegative().optional(),
  })
  .passthrough();

const quoteProductSchema = z
  .object({ itemReferenceId: z.string().optional(), price: z.number().nonnegative().finite() })
  .passthrough();

export const gelatoQuoteResponseSchema = z
  .object({
    quotes: z.array(
      z
        .object({
          id: z.string().optional(),
          itemReferenceIds: z.array(z.string()).optional(),
          products: z.array(quoteProductSchema).optional(),
          shipmentMethods: z.array(shipmentMethodSchema),
        })
        .passthrough(),
    ),
  })
  .passthrough();

export type GelatoProduct = z.infer<typeof gelatoProductSchema>;
export type GelatoShipmentMethod = z.infer<typeof shipmentMethodSchema>;
export type GelatoQuoteResponse = z.infer<typeof gelatoQuoteResponseSchema>;

export const gelatoOrderSchema = z
  .object({
    id: z.string().min(1),
    orderReferenceId: z.string().min(1),
    fulfillmentStatus: z.string().optional(),
    status: z.string().optional(),
  })
  .passthrough();

export const gelatoOrderSearchSchema = z
  .object({ orders: z.array(gelatoOrderSchema) })
  .passthrough();

export type GelatoOrder = z.infer<typeof gelatoOrderSchema>;

export const gelatoPlaceholderSchema = z
  .object({
    name: z.string().min(1),
    printArea: tolerant(z.string()),
    width: z.number().positive().finite(),
    height: z.number().positive().finite(),
  })
  .passthrough();

export const gelatoTemplateOptionSchema = z
  .object({ name: z.string().min(1), value: z.string() })
  .passthrough();

export const gelatoTemplateVariantSchema = z
  .object({
    id: z.string().min(1),
    title: tolerant(z.string()),
    productUid: z.string().min(1),
    variantOptions: tolerant(z.array(z.unknown())),
    imagePlaceholders: tolerant(z.array(z.unknown())),
  })
  .passthrough();

export const gelatoTemplateSchema = z
  .object({
    id: z.string().min(1),
    templateName: tolerant(z.string()),
    title: tolerant(z.string()),
    variants: tolerant(z.array(z.unknown())),
  })
  .passthrough();

export const gelatoStoreVariantSchema = z
  .object({
    id: z.string().min(1),
    title: tolerant(z.string()),
    productUid: tolerant(z.string()),
    connectionStatus: tolerant(z.string()),
    externalId: tolerant(z.string().nullable()),
  })
  .passthrough();

export const gelatoStoreProductSchema = z
  .object({
    id: z.string().min(1),
    storeId: tolerant(z.string()),
    externalId: tolerant(z.string().nullable()),
    title: tolerant(z.string()),
    description: tolerant(z.string().nullable()),
    status: tolerant(z.string()),
    publishingErrorCode: tolerant(z.string().nullable()),
    tags: tolerant(z.array(z.unknown())),
    variants: tolerant(z.array(z.unknown())),
    updatedAt: tolerant(z.string()),
  })
  .passthrough();

export const gelatoStoreProductListSchema = z
  .object({ products: z.array(z.unknown()) })
  .passthrough();

export type GelatoTemplate = z.infer<typeof gelatoTemplateSchema>;
export type GelatoStoreProduct = z.infer<typeof gelatoStoreProductSchema>;
