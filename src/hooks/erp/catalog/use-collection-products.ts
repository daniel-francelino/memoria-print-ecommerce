import { useCallback, useEffect, useMemo, useState } from "react";

export type CollectionProductItem = {
  id: string;
  name: string;
  status?: string;
  category?: string | null;
  /** Name of the other collection the product belongs to today, when it would be moved. */
  from?: string | null;
};

export type CollectionProductRow = { key: string; product: CollectionProductItem | null };

let rowCounter = 0;
const nextKey = () => `row-${++rowCounter}`;

const toRows = (items: CollectionProductItem[]): CollectionProductRow[] =>
  items.map((product) => ({ key: nextKey(), product }));

/**
 * Local draft of the products of a collection. Nothing is persisted here: the form reads
 * `toAdd`/`toRemove` on save. A new row stays empty until a product is picked, and only one
 * empty row can exist at a time.
 */
export function useCollectionProducts(initial: CollectionProductItem[]) {
  const [rows, setRows] = useState<CollectionProductRow[]>(() => toRows(initial));

  // Re-sync with the server list after a save (or any reload that changes the membership).
  const signature = initial.map((item) => item.id).join(",");
  useEffect(() => {
    setRows(toRows(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const initialIds = useMemo(() => new Set(initial.map((item) => item.id)), [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  const hasEmptyRow = rows.some((row) => row.product === null);
  const pickedIds = rows.flatMap((row) => (row.product ? [row.product.id] : []));

  const toAdd = rows.flatMap((row) =>
    row.product && !initialIds.has(row.product.id) ? [row.product] : [],
  );
  const toRemove = initial.filter((item) => !pickedIds.includes(item.id));

  const addRow = useCallback(() => {
    setRows((current) =>
      current.some((row) => row.product === null)
        ? current
        : [...current, { key: nextKey(), product: null }],
    );
  }, []);

  const pick = useCallback((key: string, product: CollectionProductItem) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, product } : row)));
  }, []);

  const removeRow = useCallback((key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
  }, []);

  const reset = useCallback(() => setRows(toRows(initial)), [initial]);

  return {
    rows,
    pickedIds,
    canAddRow: !hasEmptyRow,
    dirty: toAdd.length > 0 || toRemove.length > 0,
    toAdd,
    toRemove,
    addRow,
    pick,
    removeRow,
    reset,
  };
}

export type CollectionProductsDraft = ReturnType<typeof useCollectionProducts>;
