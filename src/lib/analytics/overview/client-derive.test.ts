import { describe, expect, it } from "vitest";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import {
  ClientCellKind,
  clientCellOf,
  clientEventsViewOf,
  type ClientNames,
} from "./client-derive";
import { REMOVED_ITEM } from "./analytics-texts";
import { clientEventsReportSchema, type ClientEventsReport } from "./client-types";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const C1 = "33333333-3333-4333-8333-333333333333";
const GONE = "44444444-4444-4444-8444-444444444444";
const REMOVED = "removed";

const names: ClientNames = {
  products: new Map([
    [P1, "Alpha"],
    [P2, "Beta"],
  ]),
  collections: new Map([[C1, "Coll"]]),
  removed: REMOVED,
};

type Row = ClientEventsReport["rows"][number];

const row = (partial: Partial<Row> & Pick<Row, "event" | "total">): Row => ({
  day: "2027-02-01",
  origin: "",
  product_id: null,
  collection_id: null,
  ...partial,
});

const report = (rows: Row[]): ClientEventsReport => ({
  enabled: true,
  events_since: null,
  rule_versions: [1],
  rows,
});

const valueOf = (cell: ReturnType<typeof clientCellOf> | undefined) =>
  cell?.kind === ClientCellKind.Value ? cell.value : null;

describe("clientCellOf", () => {
  it("masks 1 to 4, keeps 0 and 5 and above", () => {
    expect(clientCellOf(0)).toEqual({ kind: ClientCellKind.Value, value: 0 });
    for (const small of [1, 2, 3, 4]) expect(clientCellOf(small).kind).toBe(ClientCellKind.Small);
    expect(valueOf(clientCellOf(5))).toBe(5);
    expect(valueOf(clientCellOf(900))).toBe(900);
  });
});

describe("clientEventsViewOf", () => {
  it("splits add to bag clicks by origin per product", () => {
    const view = clientEventsViewOf(
      report([
        row({ event: ClientEvent.ProductView, product_id: P1, total: 40 }),
        row({
          event: ClientEvent.AddToBagClick,
          origin: ClientEventOrigin.ProductPage,
          product_id: P1,
          total: 12,
        }),
        row({
          event: ClientEvent.AddToBagClick,
          origin: ClientEventOrigin.Card,
          product_id: P1,
          total: 3,
        }),
      ]),
      names,
    );
    expect(view.products).toHaveLength(1);
    const [product] = view.products;
    expect(product?.name).toBe("Alpha");
    expect(valueOf(product?.views)).toBe(40);
    expect(valueOf(product?.clicksProductPage)).toBe(12);
    expect(product?.clicksCard.kind).toBe(ClientCellKind.Small);
  });

  it("sums the same product across days and collections separately", () => {
    const view = clientEventsViewOf(
      report([
        row({ day: "2027-02-01", event: ClientEvent.ProductView, product_id: P1, total: 3 }),
        row({ day: "2027-02-02", event: ClientEvent.ProductView, product_id: P1, total: 3 }),
        row({ event: ClientEvent.CollectionView, collection_id: C1, total: 9 }),
      ]),
      names,
    );
    expect(valueOf(view.products[0]?.views)).toBe(6);
    expect(valueOf(view.collections[0]?.views)).toBe(9);
    expect(view.collections[0]?.name).toBe("Coll");
  });

  it("falls back to the removed label for unknown ids", () => {
    const view = clientEventsViewOf(
      report([
        row({ event: ClientEvent.ProductView, product_id: GONE, total: 8 }),
        row({ event: ClientEvent.CollectionView, collection_id: GONE, total: 8 }),
      ]),
      names,
    );
    expect(view.products[0]?.name).toBe(REMOVED);
    expect(view.collections[0]?.name).toBe(REMOVED);
  });

  it("shows Item removido when the items report has no names at all", () => {
    expect(REMOVED_ITEM).toBe("Item removido");
    const view = clientEventsViewOf(
      report([
        row({ event: ClientEvent.ProductView, product_id: P1, total: 8 }),
        row({ event: ClientEvent.CollectionView, collection_id: C1, total: 8 }),
      ]),
      { products: new Map(), collections: new Map(), removed: REMOVED_ITEM },
    );
    expect(view.products[0]?.name).toBe(REMOVED_ITEM);
    expect(view.collections[0]?.name).toBe(REMOVED_ITEM);
  });

  it("orders products by views then clicks and days ascending", () => {
    const view = clientEventsViewOf(
      report([
        row({ day: "2027-02-03", event: ClientEvent.BagView, total: 7 }),
        row({ day: "2027-02-01", event: ClientEvent.BagView, total: 2 }),
        row({ event: ClientEvent.ProductView, product_id: P1, total: 10 }),
        row({ event: ClientEvent.ProductView, product_id: P2, total: 30 }),
      ]),
      names,
    );
    expect(view.products.map((entry) => entry.id)).toEqual([P2, P1]);
    expect(view.days.map((entry) => entry.day)).toEqual(["2027-02-01", "2027-02-03"]);
    expect(view.days[0]?.bagViews.kind).toBe(ClientCellKind.Small);
  });

  it("never exposes a raw small count in any cell", () => {
    const view = clientEventsViewOf(
      report([
        row({ event: ClientEvent.ProductView, product_id: P1, total: 4 }),
        row({ event: ClientEvent.CollectionView, collection_id: C1, total: 1 }),
        row({
          event: ClientEvent.AddToBagClick,
          origin: ClientEventOrigin.Card,
          product_id: P1,
          total: 2,
        }),
      ]),
      names,
    );
    expect(JSON.stringify(view)).not.toMatch(/"value":[1-4]\b/);
  });

  it("returns empty lists for an empty report", () => {
    expect(clientEventsViewOf(report([]), names)).toEqual({
      days: [],
      products: [],
      collections: [],
    });
  });
});

describe("clientEventsReportSchema", () => {
  const valid = {
    enabled: false,
    events_since: null,
    rule_versions: [],
    rows: [
      {
        day: "2027-02-01",
        event: "product_view",
        origin: "",
        product_id: P1,
        collection_id: null,
        total: 5,
      },
    ],
  };

  it("accepts the report shape", () => {
    expect(clientEventsReportSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects unknown events, origins and malformed rows", () => {
    const withRow = (patch: Record<string, unknown>) => ({
      ...valid,
      rows: [{ ...valid.rows[0], ...patch }],
    });
    expect(clientEventsReportSchema.safeParse(withRow({ event: "other" })).success).toBe(false);
    expect(clientEventsReportSchema.safeParse(withRow({ origin: "x" })).success).toBe(false);
    expect(clientEventsReportSchema.safeParse(withRow({ total: -1 })).success).toBe(false);
    expect(clientEventsReportSchema.safeParse(withRow({ product_id: "nope" })).success).toBe(false);
    expect(clientEventsReportSchema.safeParse({ ...valid, rows: "x" }).success).toBe(false);
    expect(clientEventsReportSchema.safeParse(null).success).toBe(false);
  });
});
