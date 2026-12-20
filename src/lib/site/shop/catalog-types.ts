import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import type { ProductSlugs } from "@/lib/shared/content/link";
import type { JsonValue, Language } from "@/lib/shared/content/types";
import { DEFAULT_LANGUAGE_CODE, SUPPORTED_LANGUAGES } from "@/lib/shared/language";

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
const richDescriptionSchema = z.custom<JsonValue>(
  (value) => typeof value === "object" && value !== null,
);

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

export const publicCurrencySchema = z.object({
  code: currencySchema,
  name: z.string(),
  exponent: z.number().int(),
});
export type PublicCurrency = z.infer<typeof publicCurrencySchema>;

export const publicCurrenciesSchema = z.array(publicCurrencySchema);

const localeSchema = z.enum(SUPPORTED_LANGUAGES).default(DEFAULT_LANGUAGE_CODE);

export const productSlugsSchema = z.record(z.enum(SUPPORTED_LANGUAGES), z.string());
export type { ProductSlugs };
export type PtProductSlugs = ProductSlugs & { pt: string };
export type SitemapProductSlugs = PtProductSlugs & {
  sellable?: boolean | undefined;
  translated?: Language[] | undefined;
};

export const productSlugRowsSchema = z.array(
  z.object({
    product_id: z.string().uuid(),
    locale: z.enum(SUPPORTED_LANGUAGES),
    slug: z.string().min(1),
    sellable: z.boolean().optional(),
  }),
);

export const productSlugsRequestSchema = z.object({ marketId: z.string().uuid() });

const translatedTextSchema = z.object({ pt: z.string(), en: z.string(), es: z.string() });

export const shopImageSchema = z.object({
  url: z.string(),
  thumbUrl: z.string(),
  width: z.number(),
  height: z.number(),
  alt: translatedTextSchema,
});
export type ShopImage = z.infer<typeof shopImageSchema>;

const translatedDocsSchema = z.object({
  pt: richDescriptionSchema,
  en: richDescriptionSchema,
  es: richDescriptionSchema,
});

export const shopRichBlockSchema = z.object({
  title: translatedTextSchema.nullable(),
  body: translatedDocsSchema.nullable(),
  image: shopImageSchema.nullable(),
});
export type ShopRichBlock = z.infer<typeof shopRichBlockSchema>;

export const shopComparisonColumnSchema = z.object({
  heading: translatedTextSchema,
  note: translatedTextSchema,
  image: shopImageSchema.nullable(),
  bullets: translatedDocsSchema.nullable(),
});
export type ShopComparisonColumn = z.infer<typeof shopComparisonColumnSchema>;

export const shopComparisonBlockSchema = z.object({
  title: translatedTextSchema.nullable(),
  subtitle: translatedTextSchema,
  columns: z.array(shopComparisonColumnSchema),
});
export type ShopComparisonBlock = z.infer<typeof shopComparisonBlockSchema>;

export const shopContentBlocksSchema = z.object({
  details: shopRichBlockSchema.nullable(),
  learnMore: shopRichBlockSchema.nullable(),
  comparison: shopComparisonBlockSchema.nullable(),
  sizeGuide: shopRichBlockSchema.nullable(),
});
export type ShopContentBlocks = z.infer<typeof shopContentBlocksSchema>;

export const catalogItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string().min(1),
  slugs: productSlugsSchema,
  fromPriceCents: centsSchema,
  previousPriceCents: centsSchema.nullable().default(null),
  variantCount: z.number().int().min(1),
  image: shopImageSchema.nullable().default(null),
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
  previousPriceCents: centsSchema.nullable().default(null),
  leadTimeDays: z.number().int().nullable(),
  options: z.array(z.object({ attribute: z.string(), option: z.string() })),
});
export type ProductVariant = z.infer<typeof productVariantSchema>;

export const productShowcaseSchema = z.object({
  id: z.string().uuid(),
  title: translatedTextSchema,
  text: translatedTextSchema,
  description: richDescriptionSchema,
  image: shopImageSchema.nullable(),
  collection: z.object({ slug: z.string(), name: z.string() }).nullable(),
});
export type ProductShowcase = z.infer<typeof productShowcaseSchema>;

export const shopProductSchema = z.object({
  status: z.nativeEnum(CatalogStatus),
  currency: currencySchema.nullable(),
  showcase: productShowcaseSchema.nullable().optional(),
  product: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      slug: z.string().min(1),
      slugs: productSlugsSchema,
      description: z.string().nullable(),
      richDescription: richDescriptionSchema.optional(),
      translatedLanguages: z.array(z.enum(SUPPORTED_LANGUAGES)).optional(),
      images: z.array(shopImageSchema).default([]),
      contentBlocks: shopContentBlocksSchema.optional(),
      variants: z.array(productVariantSchema).min(1),
    })
    .nullable(),
});
export type ShopProduct = z.infer<typeof shopProductSchema>;

const requestCurrencySchema = currencySchema.nullish();

export const catalogRequestSchema = z.object({
  marketId: z.string().uuid(),
  currency: requestCurrencySchema,
  search: z.string().max(CATALOG_SEARCH_MAX).optional(),
  limit: z.number().int().min(1).max(CATALOG_MAX_LIMIT).default(CATALOG_DEFAULT_LIMIT),
  offset: z.number().int().min(0).max(CATALOG_MAX_OFFSET).default(0),
  locale: localeSchema,
});

export const productRequestSchema = z.object({
  marketId: z.string().uuid(),
  currency: requestCurrencySchema,
  productId: z.string().uuid(),
  locale: localeSchema,
});

export const LISTING_MAX_PRODUCTS = 60;

export const listingRequestSchema = z.object({
  marketId: z.string().uuid().optional(),
  currency: requestCurrencySchema,
  collectionId: z.string().uuid().optional(),
  productIds: z.array(z.string().uuid()).max(LISTING_MAX_PRODUCTS).optional(),
  featuredOnly: z.boolean().optional(),
});
export type ListingRequest = z.infer<typeof listingRequestSchema>;

export const listingBuyableSchema = z.object({
  fromPriceCents: centsSchema,
  previousPriceCents: centsSchema.nullable().default(null),
  variantCount: z.number().int().min(1),
});

export const listingItemSchema = z.object({
  productId: z.string().uuid(),
  collectionId: z.string().uuid().nullable(),
  title: translatedTextSchema,
  text: translatedTextSchema,
  featured: z.boolean(),
  sortOrder: z.number(),
  showcasePriceCents: z.number().int().nullable(),
  image: shopImageSchema.nullable(),
  buyable: listingBuyableSchema.nullable(),
});
export type ListingItem = z.infer<typeof listingItemSchema>;

export const listingCollectionSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  description: translatedTextSchema,
  featured: z.boolean(),
  sortOrder: z.number(),
  cover: z.object({ url: z.string(), width: z.number(), height: z.number() }).nullable(),
});
export type ListingCollection = z.infer<typeof listingCollectionSchema>;

export const shopListingSchema = z.object({
  currency: currencySchema.nullable(),
  collections: z.array(listingCollectionSchema),
  items: z.array(listingItemSchema),
});
export type ShopListing = z.infer<typeof shopListingSchema>;
