import type { z } from "zod";

import { getOrderCatalogFacets, searchOrderCatalog } from "@/lib/erp/orders/orders.functions";

import type { saleCatalogFacetsSchema, searchSaleVariantsSchema } from "./schemas";
import { getSaleCatalogFacets, searchSaleVariants } from "./sales.functions";

type SearchRequest = z.input<typeof searchSaleVariantsSchema>;
type FacetsRequest = z.input<typeof saleCatalogFacetsSchema>;

/**
 * Where a catalog gets its articles: the sales screen sells what is in stock (or on a fair stand),
 * the order picker offers everything, stocked or made to order. Both answer with the same shape, so
 * the same screen and filters serve either.
 */
export type CatalogSource = {
  /** Keeps the cached answers of one source apart from the other's. */
  key: string;
  search: (request: SearchRequest) => ReturnType<typeof searchSaleVariants>;
  facets: (request: FacetsRequest) => ReturnType<typeof getSaleCatalogFacets>;
};

export const saleCatalogSource: CatalogSource = {
  key: "sale",
  search: (request) => searchSaleVariants({ data: request }),
  facets: (request) => getSaleCatalogFacets({ data: request }),
};

export const orderCatalogSource: CatalogSource = {
  key: "order",
  search: (request) => searchOrderCatalog({ data: request }),
  facets: (request) => getOrderCatalogFacets({ data: request }),
};
