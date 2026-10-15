import { useState } from "react";

import type { Offer } from "@/lib/erp/catalog/types";

export const ALL_FILTER = "all";

type Values = { categoryId: string; collectionId: string; offer: string };

/**
 * Category / collection / offer filters of the products list. Changing one goes back to the
 * first page. `params` holds only the filters in use, ready to spread into the list query.
 */
export function useProductFilters(list: { setPage: (page: number) => void }) {
  const [values, setValues] = useState<Values>({
    categoryId: ALL_FILTER,
    collectionId: ALL_FILTER,
    offer: ALL_FILTER,
  });

  return {
    values,
    set: (key: keyof Values, value: string) => {
      setValues((current) => ({ ...current, [key]: value }));
      list.setPage(1);
    },
    params: {
      ...(values.categoryId !== ALL_FILTER ? { categoryId: values.categoryId } : {}),
      ...(values.collectionId !== ALL_FILTER ? { collectionId: values.collectionId } : {}),
      ...(values.offer !== ALL_FILTER ? { offer: values.offer as Offer } : {}),
    },
  };
}

export type ProductFilters = ReturnType<typeof useProductFilters>;
