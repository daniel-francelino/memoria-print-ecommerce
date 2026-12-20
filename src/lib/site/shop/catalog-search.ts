import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import type { Language } from "@/lib/shared/content/types";
import { parsePageParam } from "@/lib/site/shop/catalog-pagination";
import {
  CATALOG_SEARCH_MAX,
  type ListingItem,
  type ShopImage,
  type ShopListing,
} from "@/lib/site/shop/catalog-types";

export const CATALOG_PAGE_SIZE = 36;

export const CatalogSort = {
  Featured: "featured",
  PriceAsc: "price_asc",
  PriceDesc: "price_desc",
} as const;
export type CatalogSort = ValueOf<typeof CatalogSort>;

const queryOf = (value: unknown): string | undefined => {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string") return undefined;
  const trimmed = text.trim().slice(0, CATALOG_SEARCH_MAX);
  return trimmed || undefined;
};

const isOn = (value: unknown): true | undefined =>
  value === true || value === 1 || value === "1" || value === "true" ? true : undefined;

export const catalogSearchSchema = z.object({
  q: z.preprocess(queryOf, z.string().optional()),
  sort: z.nativeEnum(CatalogSort).optional().catch(undefined),
  available: z.preprocess(isOn, z.literal(true).optional()),
  page: z.preprocess(parsePageParam, z.number().int().nonnegative().optional()),
});
export type CatalogSearch = z.output<typeof catalogSearchSchema>;

export const parseCatalogSearch = (search: Record<string, unknown>): CatalogSearch =>
  catalogSearchSchema.parse(search);

export type CatalogSearchPatch = {
  q?: string | undefined;
  sort?: CatalogSort | undefined;
  available?: boolean | undefined;
};

export const buildCatalogSearch = ({ q, sort, available }: CatalogSearchPatch): CatalogSearch => ({
  ...(q ? { q } : {}),
  ...(sort && sort !== CatalogSort.Featured ? { sort } : {}),
  ...(available ? { available: true as const } : {}),
});

export const isRefinedSearch = (search: CatalogSearch): boolean =>
  Boolean(search.q || search.available || search.sort);

export type CatalogEntry = {
  id: string;
  name: string;
  text: string;
  collectionId: string | null;
  image: ShopImage | null;
  buyable: {
    fromPriceCents: number;
    previousPriceCents: number | null;
    variantCount: number;
  } | null;
};

export const catalogEntryOf = (item: ListingItem, language: Language): CatalogEntry => ({
  id: item.productId,
  name: item.title[language].trim() || item.title.pt,
  text: item.text[language].trim() || item.text.pt,
  collectionId: item.collectionId,
  image: item.image,
  buyable: item.buyable,
});

const fold = (value: string): string => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const byAvailability = (left: CatalogEntry, right: CatalogEntry): number =>
  Number(Boolean(right.buyable)) - Number(Boolean(left.buyable));

const byPrice =
  (direction: 1 | -1) =>
  (left: CatalogEntry, right: CatalogEntry): number =>
    left.buyable && right.buyable
      ? direction * (left.buyable.fromPriceCents - right.buyable.fromPriceCents)
      : 0;

const comparatorOf = (sort: CatalogSort) => {
  if (sort === CatalogSort.PriceAsc) return byPrice(1);
  if (sort === CatalogSort.PriceDesc) return byPrice(-1);
  return () => 0;
};

export const sortEntries = (entries: CatalogEntry[], sort: CatalogSort): CatalogEntry[] => {
  const within = comparatorOf(sort);
  return [...entries].sort((left, right) => byAvailability(left, right) || within(left, right));
};

export const refineEntries = (entries: CatalogEntry[], search: CatalogSearch): CatalogEntry[] => {
  const needle = search.q ? fold(search.q) : "";
  const matched = entries.filter(
    (entry) =>
      (!search.available || entry.buyable) &&
      (!needle || fold(`${entry.name} ${entry.text}`).includes(needle)),
  );
  return sortEntries(matched, search.sort ?? CatalogSort.Featured);
};

export const scopeItemCount = (listing: ShopListing, slug: string | null): number | null => {
  if (!slug) return listing.items.length;
  const collection = listing.collections.find((item) => item.slug === slug);
  if (!collection) return null;
  return listing.items.filter((item) => item.collectionId === collection.id).length;
};
