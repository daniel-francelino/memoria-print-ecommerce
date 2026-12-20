import { describe, expect, it } from "vitest";
import { emptyColumnKeys, filterRows, limitRows, resolveColumns } from "./table-logic";

type Row = { name: string; views: number; exits: number };
const ROWS: Row[] = [
  { name: "Pôster Árvore", views: 10, exits: 0 },
  { name: "Caneca", views: 7, exits: 0 },
];
const COLUMNS = [
  { key: "views", header: "Vistas", valueOf: (r: Row) => r.views },
  { key: "exits", header: "Saída", hideWhenEmpty: true, valueOf: (r: Row) => r.exits },
];

describe("filterRows", () => {
  it("ignores case and diacritics", () => {
    expect(filterRows(ROWS, "arvore", (r) => r.name)).toHaveLength(1);
  });
  it("returns all for blank query", () => {
    expect(filterRows(ROWS, "  ", (r) => r.name)).toHaveLength(2);
  });
});

describe("limitRows", () => {
  it("limits unless showAll", () => {
    expect(limitRows(ROWS, 1, false)).toHaveLength(1);
    expect(limitRows(ROWS, 1, true)).toHaveLength(2);
  });
});

describe("column visibility", () => {
  it("hides empty columns only when opted in", () => {
    expect(emptyColumnKeys(ROWS, COLUMNS)).toEqual(["exits"]);
  });
  it("never hides on empty rows", () => {
    expect(emptyColumnKeys([], COLUMNS)).toEqual([]);
  });
  it("reveals a hidden column", () => {
    expect(resolveColumns(ROWS, COLUMNS, new Set()).hidden.map((c) => c.key)).toEqual(["exits"]);
    const shown = resolveColumns(ROWS, COLUMNS, new Set(["exits"]));
    expect(shown.hidden).toEqual([]);
    expect(shown.visible).toHaveLength(2);
  });
});
