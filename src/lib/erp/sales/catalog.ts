import { ALL, type All, type ValueOf } from "@/lib/shared/enums";

/** Sort orders of the sales catalog (the database applies them: see `search_sale_variants`). */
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

/** The options actually chosen (the "all" placeholders dropped), ready for the request. */
export const chosenOptions = (options: Record<string, string>) =>
  Object.fromEntries(Object.entries(options).filter(([, name]) => name !== ALL));

/** Request fields of the filters that are on (nothing for the ones left at "all"). */
export const filterRequest = (filters: SaleCatalogFilters) => {
  const options = chosenOptions(filters.options);
  return {
    ...(filters.categoryId !== ALL ? { categoryId: filters.categoryId } : {}),
    ...(filters.collectionId !== ALL ? { collectionId: filters.collectionId } : {}),
    ...(filters.availability !== ALL ? { inStock: true } : {}),
    ...(Object.keys(options).length > 0 ? { options } : {}),
  };
};
