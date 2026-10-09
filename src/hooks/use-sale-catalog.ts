import { useMemo, useState } from "react";

import type { FilterGroup } from "@/components/admin/list-filters";
import { ALL } from "@/lib/enums";
import {
  SaleAvailability,
  SaleSort,
  categoriesOf,
  collectionsOf,
  noSaleFilters,
  optionGroupsOf,
  scopeVariants,
  visibleVariants,
  type SaleCatalogFilters,
} from "@/lib/sales/catalog";
import type { SaleCatalogVariant } from "@/lib/sales/types";

const OPTION_PREFIX = "option:";

/**
 * Filters and sort of the sales catalog, over the variations the search returned. `groups` are the
 * selects for the shared `ListFilters` panel: category, collection, availability and one per
 * attribute (size, colour…) found in what is left.
 */
export function useSaleCatalog(variants: SaleCatalogVariant[]) {
  const [filters, setFilters] = useState<SaleCatalogFilters>(noSaleFilters);
  const [sort, setSort] = useState<SaleSort>(SaleSort.Name);

  const scoped = useMemo(() => scopeVariants(variants, filters), [variants, filters]);
  const visible = useMemo(() => visibleVariants(scoped, filters, sort), [scoped, filters, sort]);

  const groups = useMemo((): FilterGroup[] => {
    const categories = categoriesOf(variants);
    const collections = collectionsOf(variants);
    const all = (label: string) => ({ value: ALL, label });
    const toOptions = (items: { id: string; name: string }[]) =>
      items.map((item) => ({ value: item.id, label: item.name }));

    return [
      ...(categories.length > 1
        ? [
            {
              id: "category",
              label: "Categoria",
              value: filters.categoryId,
              defaultValue: ALL,
              options: [all("Todas as categorias"), ...toOptions(categories)],
              // Options belong to the categories that define them.
              onChange: (value: string) =>
                setFilters((current) => ({ ...current, categoryId: value, options: {} })),
            },
          ]
        : []),
      ...(collections.length > 0
        ? [
            {
              id: "collection",
              label: "Coleção",
              value: filters.collectionId,
              defaultValue: ALL,
              options: [all("Todas as coleções"), ...toOptions(collections)],
              onChange: (value: string) =>
                setFilters((current) => ({ ...current, collectionId: value })),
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
          setFilters((current) => ({
            ...current,
            availability: value as SaleCatalogFilters["availability"],
          })),
      },
      ...optionGroupsOf(scoped).map((group) => ({
        id: `${OPTION_PREFIX}${group.attribute}`,
        label: group.attribute,
        value: filters.options[group.attribute] ?? ALL,
        defaultValue: ALL,
        options: [
          all(`Todos (${group.attribute.toLowerCase()})`),
          ...group.names.map((name) => ({ value: name, label: name })),
        ],
        onChange: (value: string) =>
          setFilters((current) => ({
            ...current,
            options: { ...current.options, [group.attribute]: value },
          })),
      })),
    ];
  }, [variants, scoped, filters]);

  return {
    sort,
    setSort,
    groups,
    visible,
    filtered: groups.some((g) => g.value !== g.defaultValue),
  };
}
