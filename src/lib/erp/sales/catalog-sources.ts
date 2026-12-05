import type { z } from "zod";
import { getOrderCatalogFacets, searchOrderCatalog } from "@/lib/erp/orders/orders.functions";
import type { saleCatalogFacetsSchema, searchSaleVariantsSchema } from "./schemas";
import { getSaleCatalogFacets, searchSaleVariants } from "./sales.functions";

type SearchRequest = z.input<typeof searchSaleVariantsSchema>;
type FacetsRequest = z.input<typeof saleCatalogFacetsSchema>;

export type CatalogSource = {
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
