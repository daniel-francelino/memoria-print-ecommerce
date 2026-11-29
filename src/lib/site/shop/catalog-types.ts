import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const CATALOG_DEFAULT_LIMIT = 24;
export const CATALOG_MAX_LIMIT = 48;
export const CATALOG_MAX_OFFSET = 10_000;
export const CATALOG_SEARCH_MAX = 80;

export const CatalogStatus = {
  Ok: "ok",
  MarketNotOpen: "market_not_open",
  Unavailable: "unavailable",
  ItemUnavailable: "item_unavailable",
} as const;
export type CatalogStatus = ValueOf<typeof CatalogStatus>;

export const catalogStatusLabels: Record<
  Exclude<CatalogStatus, typeof CatalogStatus.Ok>,
  string
> = {
  [CatalogStatus.MarketNotOpen]: "A loja ainda não envia para o seu país.",
  [CatalogStatus.Unavailable]: "Indisponível no momento. Tente novamente mais tarde.",
  [CatalogStatus.ItemUnavailable]: "Este item não está disponível no momento.",
};

const centsSchema = z.number().int().min(1);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);

export const publicMarketSchema = z.object({
  id: z.string().uuid(),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  name: z.string(),
  currency: currencySchema,
  defaultLocale: z.string().nullable(),
  locales: z.array(z.string()),
  urlPrefix: z.string().nullable(),
});
export type PublicMarket = z.infer<typeof publicMarketSchema>;

export const publicMarketsSchema = z.array(publicMarketSchema);

export const catalogItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  fromPriceCents: centsSchema,
  variantCount: z.number().int().min(1),
});
export type CatalogItem = z.infer<typeof catalogItemSchema>;

export const catalogPageSchema = z.object({
  status: z.nativeEnum(CatalogStatus),
  currency: currencySchema.nullable(),
  total: z.number().int().min(0),
  items: z.array(catalogItemSchema),
});
export type CatalogPage = z.infer<typeof catalogPageSchema>;

export const productVariantSchema = z.object({
  id: z.string().uuid(),
  sku: z.string(),
  priceCents: centsSchema,
  leadTimeDays: z.number().int().nullable(),
  options: z.array(z.object({ attribute: z.string(), option: z.string() })),
});
export type ProductVariant = z.infer<typeof productVariantSchema>;

export const shopProductSchema = z.object({
  status: z.nativeEnum(CatalogStatus),
  currency: currencySchema.nullable(),
  product: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      description: z.string().nullable(),
      variants: z.array(productVariantSchema).min(1),
    })
    .nullable(),
});
export type ShopProduct = z.infer<typeof shopProductSchema>;

export const catalogRequestSchema = z.object({
  marketId: z.string().uuid(),
  search: z.string().max(CATALOG_SEARCH_MAX).optional(),
  limit: z.number().int().min(1).max(CATALOG_MAX_LIMIT).default(CATALOG_DEFAULT_LIMIT),
  offset: z.number().int().min(0).max(CATALOG_MAX_OFFSET).default(0),
});

export const productRequestSchema = z.object({
  marketId: z.string().uuid(),
  productId: z.string().uuid(),
});
