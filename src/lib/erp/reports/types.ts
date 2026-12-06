import type { Offer } from "@/lib/erp/catalog/types";
import type { ValueOf } from "@/lib/shared/enums";

export const ProductRanking = {
  Units: "units",
  Revenue: "revenue",
} as const;
export type ProductRanking = ValueOf<typeof ProductRanking>;

export const Bucket = {
  Day: "day",
  Week: "week",
  Month: "month",
} as const;
export type Bucket = ValueOf<typeof Bucket>;
export const Group = {
  Product: "product",
  Variant: "variant",
  Category: "category",
  Collection: "collection",
} as const;
export type Group = ValueOf<typeof Group>;

export type ReportFilters = {
  from: string;
  to: string;
  channel?: string | undefined;
  currency?: string | undefined;
  offer?: Offer | undefined;
  categoryId?: string | undefined;
  collectionId?: string | undefined;
  productId?: string | undefined;
};

export const CostState = {
  Definitive: "definitive",
  Estimated: "estimated",
  Pending: "pending",
} as const;
export type CostState = ValueOf<typeof CostState>;

export type Overview = {
  version: string;
  generatedAt: string;
  from: string;
  to: string;
  currency: string;
  costComparable: boolean;
  filtered: boolean;
  scoped: boolean;
  sales: {
    count: number;
    netCents: number;
    units: number;
    averageCents: number | null;
    returnsCount: number | null;
    returnsCents: number;
  };
  quality: { lines: number; missing: number; estimated: number; partial: number; actual: number };
  profit?: {
    costCents: number;
    costState: CostState;
    marginCents: number;
    marginPercent: number | null;
    operatingExpensesCents: number | null;
    resultCents: number | null;
    resultPercent: number | null;
  };
  cash: {
    netCents: number;
    receiptsCents: number;
    refundsCents: number;
    reversalsCents: number;
  } | null;
  balances: {
    toCollectCents: number;
    toRefundCents: number;
    overdueAccounts: number;
    overdueCents: number;
  } | null;
  supplierNetCents: number | null;
  openOrders: { count: number; agreedCents: number } | null;
};

export type SeriesPoint = {
  bucket: string;
  sales: number;
  netCents: number;
  units: number;
  costCents: number | null;
};

export type TopItem = {
  key: string;
  label: string;
  units: number;
  revenueCents: number;
  costCents: number | null;
  costMissing: boolean | null;
};

export type ChannelRow = {
  channel: string;
  name: string;
  sales: number;
  netCents: number;
  units: number;
  costCents: number | null;
  costMissing: boolean | null;
};

export type FairRow = {
  label: string;
  sales: number;
  netCents: number;
  costCents: number | null;
  expensesCents: number | null;
  resultCents: number | null;
  costMissing: boolean | null;
};

export type CashPoint = {
  bucket: string;
  receiptsCents: number;
  refundsCents: number;
  reversalsCents: number;
  netCents: number;
  supplierNetCents: number | null;
};

export type FilterOptions = {
  channels: { key: string; name: string }[];
  categories: { id: string; name: string }[];
  collections: { id: string; name: string }[];
  currencies: string[];
  baseCurrency: string;
};

export const groupLabels: Record<Group, string> = {
  [Group.Product]: "Produto",
  [Group.Variant]: "Variação / SKU",
  [Group.Category]: "Categoria",
  [Group.Collection]: "Coleção",
};

export const MAX_DAYS_DAILY = 62;

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

export const bucketFor = (from: string, to: string): Bucket => {
  const days = daysBetween(from, to) + 1;
  if (days <= MAX_DAYS_DAILY) return Bucket.Day;
  if (days <= 400) return Bucket.Week;
  return Bucket.Month;
};

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

export const previousRange = (from: string, to: string) => {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const lastOfMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  if (start.getUTCDate() === 1 && end.getTime() === lastOfMonth.getTime()) {
    const prevStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1));
    const prevEnd = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 0));
    return { from: iso(prevStart.getTime()), to: iso(prevEnd.getTime()) };
  }
  const length = daysBetween(from, to) + 1;
  return { from: iso(start.getTime() - length * DAY), to: iso(start.getTime() - DAY) };
};
