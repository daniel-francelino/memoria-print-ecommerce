import { ALL, type All, type ValueOf } from "@/lib/enums";

import type { SaleCatalogVariant } from "./types";

export const SaleSort = {
  Name: "name",
  PriceAsc: "price_asc",
  PriceDesc: "price_desc",
  Available: "available",
} as const;
export type SaleSort = ValueOf<typeof SaleSort>;

export const saleSortLabels: Record<SaleSort, string> = {
  [SaleSort.Name]: "Nome (A–Z)",
  [SaleSort.PriceAsc]: "Preço: do mais baixo",
  [SaleSort.PriceDesc]: "Preço: do mais alto",
  [SaleSort.Available]: "Mais disponíveis",
};

const compare: Record<SaleSort, (a: SaleCatalogVariant, b: SaleCatalogVariant) => number> = {
  [SaleSort.Name]: (a, b) =>
    a.productName.localeCompare(b.productName, "pt") || a.sku.localeCompare(b.sku),
  [SaleSort.PriceAsc]: (a, b) => a.priceCents - b.priceCents,
  [SaleSort.PriceDesc]: (a, b) => b.priceCents - a.priceCents,
  [SaleSort.Available]: (a, b) => b.available - a.available,
};

export const SaleAvailability = { InStock: "in_stock" } as const;
export type SaleAvailability = All | typeof SaleAvailability.InStock;

/** Filters of the sales catalog. `options` maps an attribute name (Tamanho…) to the chosen option name. */
export type SaleCatalogFilters = {
  categoryId: string;
  collectionId: string;
  availability: SaleAvailability;
  options: Record<string, string>;
};

export const noSaleFilters: SaleCatalogFilters = {
  categoryId: ALL,
  collectionId: ALL,
  availability: ALL,
  options: {},
};

type Named = { id: string; name: string };

const byName = (a: Named, b: Named) => a.name.localeCompare(b.name, "pt");

export const categoriesOf = (variants: SaleCatalogVariant[]): Named[] =>
  [...new Map(variants.map((item) => [item.categoryId, item.categoryName])).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort(byName);

export const collectionsOf = (variants: SaleCatalogVariant[]): Named[] =>
  [
    ...new Map(
      variants.flatMap((item): [string, string][] =>
        item.collectionId && item.collectionName ? [[item.collectionId, item.collectionName]] : [],
      ),
    ).entries(),
  ]
    .map(([id, name]) => ({ id, name }))
    .sort(byName);

/** Narrowed by category, collection and availability: the options on offer come from here. */
export const scopeVariants = (variants: SaleCatalogVariant[], filters: SaleCatalogFilters) =>
  variants.filter(
    (item) =>
      (filters.categoryId === ALL || item.categoryId === filters.categoryId) &&
      (filters.collectionId === ALL || item.collectionId === filters.collectionId) &&
      (filters.availability === ALL || item.available > 0),
  );

/** Attributes (size, colour…) and their options present in `scoped`, by attribute name. */
export const optionGroupsOf = (scoped: SaleCatalogVariant[]) => {
  const groups = new Map<string, Set<string>>();
  for (const item of scoped) {
    for (const option of item.options) {
      const names = groups.get(option.attributeName) ?? new Set<string>();
      groups.set(option.attributeName, names.add(option.optionName));
    }
  }
  return [...groups.entries()].map(([attribute, names]) => ({
    attribute,
    names: [...names].sort((a, b) => a.localeCompare(b, "pt", { numeric: true })),
  }));
};

/**
 * What the screen shows: the scoped variations that match the chosen options, in the chosen order.
 * A chosen option that is no longer on offer (another collection, say) stops counting.
 */
export const visibleVariants = (
  scoped: SaleCatalogVariant[],
  filters: SaleCatalogFilters,
  sort: SaleSort,
) => {
  const offered = new Map(optionGroupsOf(scoped).map((group) => [group.attribute, group.names]));
  const chosen = Object.entries(filters.options).filter(
    ([attribute, name]) => name !== ALL && offered.get(attribute)?.includes(name),
  );
  return scoped
    .filter((item) =>
      chosen.every(([attribute, name]) =>
        item.options.some(
          (option) => option.attributeName === attribute && option.optionName === name,
        ),
      ),
    )
    .sort(compare[sort]);
};
