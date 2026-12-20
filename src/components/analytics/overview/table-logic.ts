export type ToolbarColumn<R> = {
  key: string;
  header: string;
  hideWhenEmpty?: boolean;
  valueOf: (row: R) => number;
};

const DIACRITICS = /\p{Diacritic}/gu;

export const normalizeQuery = (text: string) =>
  text.normalize("NFD").replace(DIACRITICS, "").toLowerCase().trim();

export const filterRows = <R>(rows: readonly R[], query: string, textOf: (row: R) => string) => {
  const needle = normalizeQuery(query);
  return needle === ""
    ? [...rows]
    : rows.filter((row) => normalizeQuery(textOf(row)).includes(needle));
};

export const limitRows = <R>(rows: readonly R[], limit: number, showAll: boolean) =>
  showAll || rows.length <= limit ? [...rows] : rows.slice(0, limit);

export const emptyColumnKeys = <R>(rows: readonly R[], columns: readonly ToolbarColumn<R>[]) =>
  rows.length === 0
    ? []
    : columns
        .filter((column) => column.hideWhenEmpty && rows.every((row) => column.valueOf(row) === 0))
        .map((column) => column.key);

export const resolveColumns = <R>(
  rows: readonly R[],
  columns: readonly ToolbarColumn<R>[],
  revealed: ReadonlySet<string>,
) => {
  const empty = new Set(emptyColumnKeys(rows, columns));
  const isHidden = (column: ToolbarColumn<R>) => empty.has(column.key) && !revealed.has(column.key);
  return {
    visible: columns.filter((column) => !isHidden(column)),
    hidden: columns.filter(isHidden),
  };
};
