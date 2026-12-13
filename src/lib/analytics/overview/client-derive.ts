import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import type { ClientEventsReport } from "./client-types";
import { isSmallCell } from "@/lib/analytics/overview/cells";

export const ClientCellKind = {
  Value: "value",
  Small: "small",
} as const;
export type ClientCellKind = (typeof ClientCellKind)[keyof typeof ClientCellKind];

export type ClientCell =
  { kind: typeof ClientCellKind.Value; value: number } | { kind: typeof ClientCellKind.Small };

export const clientCellOf = (value: number): ClientCell =>
  isSmallCell(value) ? { kind: ClientCellKind.Small } : { kind: ClientCellKind.Value, value };

export type ClientDayRow = {
  day: string;
  productViews: ClientCell;
  collectionViews: ClientCell;
  addToBag: ClientCell;
  bagViews: ClientCell;
};

export type ClientProductRow = {
  id: string;
  name: string;
  views: ClientCell;
  clicksProductPage: ClientCell;
  clicksCard: ClientCell;
};

export type ClientCollectionRow = { id: string; name: string; views: ClientCell };

export type ClientEventsView = {
  days: ClientDayRow[];
  products: ClientProductRow[];
  collections: ClientCollectionRow[];
};

export type ClientNames = {
  products: ReadonlyMap<string, string>;
  collections: ReadonlyMap<string, string>;
  removed: string;
};

type DayCounts = Record<ClientEvent, number>;
type ProductCounts = { views: number; page: number; card: number };

const emptyDay = (): DayCounts => ({
  [ClientEvent.ProductView]: 0,
  [ClientEvent.CollectionView]: 0,
  [ClientEvent.AddToBagClick]: 0,
  [ClientEvent.BagView]: 0,
});

const addToProduct = (product: ProductCounts, row: ClientEventsReport["rows"][number]) => {
  if (row.event === ClientEvent.ProductView) product.views += row.total;
  if (row.event !== ClientEvent.AddToBagClick) return;
  if (row.origin === ClientEventOrigin.ProductPage) product.page += row.total;
  if (row.origin === ClientEventOrigin.Card) product.card += row.total;
};

export const clientEventsViewOf = (
  report: ClientEventsReport,
  names: ClientNames,
): ClientEventsView => {
  const byDay = new Map<string, DayCounts>();
  const byProduct = new Map<string, ProductCounts>();
  const byCollection = new Map<string, number>();
  for (const row of report.rows) {
    const day = byDay.get(row.day) ?? emptyDay();
    day[row.event] += row.total;
    byDay.set(row.day, day);
    if (row.product_id !== null) {
      const product = byProduct.get(row.product_id) ?? { views: 0, page: 0, card: 0 };
      addToProduct(product, row);
      byProduct.set(row.product_id, product);
    }
    if (row.collection_id !== null && row.event === ClientEvent.CollectionView) {
      byCollection.set(row.collection_id, (byCollection.get(row.collection_id) ?? 0) + row.total);
    }
  }
  const days = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, counts]) => ({
      day,
      productViews: clientCellOf(counts[ClientEvent.ProductView]),
      collectionViews: clientCellOf(counts[ClientEvent.CollectionView]),
      addToBag: clientCellOf(counts[ClientEvent.AddToBagClick]),
      bagViews: clientCellOf(counts[ClientEvent.BagView]),
    }));
  const products = [...byProduct.entries()]
    .map(([id, counts]) => ({
      id,
      name: names.products.get(id) ?? names.removed,
      counts,
    }))
    .sort(
      (a, b) =>
        b.counts.views - a.counts.views ||
        b.counts.page + b.counts.card - (a.counts.page + a.counts.card) ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    )
    .map(({ id, name, counts }) => ({
      id,
      name,
      views: clientCellOf(counts.views),
      clicksProductPage: clientCellOf(counts.page),
      clicksCard: clientCellOf(counts.card),
    }));
  const collections = [...byCollection.entries()]
    .map(([id, total]) => ({ id, name: names.collections.get(id) ?? names.removed, total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map(({ id, name, total }) => ({ id, name, views: clientCellOf(total) }));
  return { days, products, collections };
};
