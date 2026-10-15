import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import type { FilterGroup } from "@/components/shared/admin/list-filters";
import { ALL } from "@/lib/shared/enums";
import {
  SaleAvailability,
  SaleSort,
  chosenOptions,
  filterRequest,
  noSaleFilters,
  type SaleCatalogFilters,
} from "@/lib/erp/sales/catalog";
import { saleCatalogSource, type CatalogSource } from "@/lib/erp/sales/catalog-sources";

const OPTION_PREFIX = "option:";

/** Variations loaded per scroll step. */
export const SALE_CATALOG_PAGE_SIZE = 24;

/**
 * The sales catalog: filters and sort sent to the database, one page at a time (infinite scroll),
 * plus the filter options for the current search. `groups` are the selects for the shared
 * `ListFilters` panel: category, collection, availability and one per attribute (size, colour…).
 */
export function useSaleCatalog({
  search,
  fairId,
  source = saleCatalogSource,
}: {
  search: string;
  /** Selling at a fair edition: only what is on its stand. */
  fairId?: string | undefined;
  /** Where the articles come from; the sales ones by default. */
  source?: CatalogSource;
}) {
  const [filters, setFilters] = useState<SaleCatalogFilters>(noSaleFilters);
  const [sort, setSort] = useState<SaleSort>(SaleSort.Name);

  const scope = { fairId, search: search || undefined };
  const scopeFilters = filterRequest({ ...filters, options: {} });

  const facetsQuery = useQuery({
    queryKey: ["sale-catalog-facets", source.key, scope, scopeFilters],
    queryFn: () => source.facets({ ...scope, ...scopeFilters }),
    placeholderData: keepPreviousData,
  });
  const facets = facetsQuery.data?.ok ? facetsQuery.data.facets : undefined;

  // A chosen option that the other filters no longer offer stops counting.
  const options = useMemo(() => {
    const offered = new Map((facets?.options ?? []).map((item) => [item.attribute, item.names]));
    return Object.fromEntries(
      Object.entries(chosenOptions(filters.options)).filter(([attribute, name]) =>
        offered.get(attribute)?.includes(name),
      ),
    );
  }, [facets, filters.options]);

  const request = {
    ...scope,
    ...scopeFilters,
    ...(Object.keys(options).length > 0 ? { options } : {}),
    sort,
    pageSize: SALE_CATALOG_PAGE_SIZE,
  };
  const query = useInfiniteQuery({
    queryKey: ["sale-variants", source.key, request],
    queryFn: ({ pageParam }) => source.search({ ...request, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => {
      if (!last.ok) return undefined;
      const loaded = pages.reduce((sum, page) => sum + (page.ok ? page.rows.length : 0), 0);
      return loaded < last.total ? pages.length + 1 : undefined;
    },
    placeholderData: keepPreviousData,
  });

  const pages = query.data?.pages ?? [];
  const failed = pages.find((page) => !page.ok);
  const variants = pages.flatMap((page) => (page.ok ? page.rows : []));
  const first = pages[0];

  const groups = useMemo((): FilterGroup[] => {
    const all = (label: string) => ({ value: ALL, label });
    const toOptions = (items: { id: string; name: string }[]) =>
      items.map((item) => ({ value: item.id, label: item.name }));
    const set = (patch: Partial<SaleCatalogFilters>) =>
      setFilters((current) => ({ ...current, ...patch }));

    return [
      ...((facets?.categories.length ?? 0) > 1
        ? [
            {
              id: "category",
              label: "Categoria",
              value: filters.categoryId,
              defaultValue: ALL,
              options: [all("Todas as categorias"), ...toOptions(facets?.categories ?? [])],
              // Options belong to the categories that define them.
              onChange: (value: string) => set({ categoryId: value, options: {} }),
            },
          ]
        : []),
      ...((facets?.collections.length ?? 0) > 0
        ? [
            {
              id: "collection",
              label: "Coleção",
              value: filters.collectionId,
              defaultValue: ALL,
              options: [all("Todas as coleções"), ...toOptions(facets?.collections ?? [])],
              onChange: (value: string) => set({ collectionId: value }),
            },
          ]
        : []),
      {
        id: "availability",
        label: "Disponibilidade",
        value: filters.availability,
        defaultValue: ALL,
        options: [
          all("Toda a disponibilidade"),
          { value: SaleAvailability.InStock, label: "Só com disponibilidade" },
        ],
        onChange: (value: string) =>
          set({ availability: value as SaleCatalogFilters["availability"] }),
      },
      ...(facets?.options ?? []).map((group) => ({
        id: `${OPTION_PREFIX}${group.attribute}`,
        label: group.attribute,
        value: options[group.attribute] ?? ALL,
        defaultValue: ALL,
        options: [
          all(`Todos (${group.attribute.toLowerCase()})`),
          ...[...group.names]
            .sort((a, b) => a.localeCompare(b, "pt", { numeric: true }))
            .map((name) => ({ value: name, label: name })),
        ],
        onChange: (value: string) =>
          setFilters((current) => ({
            ...current,
            options: { ...current.options, [group.attribute]: value },
          })),
      })),
    ];
  }, [facets, filters, options]);

  return {
    sort,
    setSort,
    groups,
    filtered: groups.some((group) => group.value !== group.defaultValue),
    variants,
    total: first?.ok ? first.total : 0,
    error: failed && !failed.ok ? failed.message : null,
    /** First load, or a new search/filter with nothing to show yet. */
    loading: query.isPending || (query.isPlaceholderData && query.isFetching),
    loadingMore: query.isFetchingNextPage,
    hasMore: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
  };
}
