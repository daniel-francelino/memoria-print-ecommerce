import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import type { Language } from "@/lib/shared/content/types";
import {
  CATALOG_DEFAULT_LIMIT,
  CATALOG_SEARCH_MAX,
  type ListingItem,
  type ShopImage,
} from "@/lib/site/shop/catalog-types";

export const CATALOG_PAGE_SIZE = CATALOG_DEFAULT_LIMIT;
export const CATALOG_MAX_PAGE = 500;
const FIRST_PAGE = 1;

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
  page: z
    .number()
    .int()
    .min(FIRST_PAGE + 1)
    .max(CATALOG_MAX_PAGE)
    .optional()
    .catch(undefined),
});
export type CatalogSearch = z.output<typeof catalogSearchSchema>;

export const parseCatalogSearch = (search: Record<string, unknown>): CatalogSearch =>
  catalogSearchSchema.parse(search);

export type CatalogSearchPatch = {
  q?: string | undefined;
  sort?: CatalogSort | undefined;
  available?: boolean | undefined;
  page?: number | undefined;
};

export const buildCatalogSearch = ({
  q,
  sort,
  available,
  page,
}: CatalogSearchPatch): CatalogSearch => ({
  ...(q ? { q } : {}),
  ...(sort && sort !== CatalogSort.Featured ? { sort } : {}),
  ...(available ? { available: true as const } : {}),
  ...(page && page > FIRST_PAGE ? { page } : {}),
});

export const isRefinedSearch = (search: CatalogSearch): boolean =>
  Boolean(search.q || search.available || search.sort);

export type CatalogEntry = {
  id: string;
  name: string;
  text: string;
  collectionId: string | null;
  image: ShopImage | null;
  buyable: { fromPriceCents: number; variantCount: number } | null;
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

const compareByPrice =
  (direction: 1 | -1) =>
  (left: CatalogEntry, right: CatalogEntry): number => {
    if (!left.buyable && !right.buyable) return 0;
    if (!left.buyable) return 1;
    if (!right.buyable) return -1;
    return direction * (left.buyable.fromPriceCents - right.buyable.fromPriceCents);
  };

const sorted = (entries: CatalogEntry[], sort: CatalogSort): CatalogEntry[] => {
  if (sort === CatalogSort.PriceAsc) return [...entries].sort(compareByPrice(1));
  if (sort === CatalogSort.PriceDesc) return [...entries].sort(compareByPrice(-1));
  return entries;
};

export const refineEntries = (entries: CatalogEntry[], search: CatalogSearch): CatalogEntry[] => {
  const needle = search.q ? fold(search.q) : "";
  const matched = entries.filter(
    (entry) =>
      (!search.available || entry.buyable) &&
      (!needle || fold(`${entry.name} ${entry.text}`).includes(needle)),
  );
  return sorted(matched, search.sort ?? CatalogSort.Featured);
};

export const pageCountOf = (total: number): number =>
  Math.max(FIRST_PAGE, Math.ceil(total / CATALOG_PAGE_SIZE));

export const clampPage = (page: number | undefined, total: number): number =>
  Math.min(page ?? FIRST_PAGE, pageCountOf(total));

export const pageEntries = (entries: CatalogEntry[], page: number): CatalogEntry[] =>
  entries.slice((page - FIRST_PAGE) * CATALOG_PAGE_SIZE, page * CATALOG_PAGE_SIZE);
