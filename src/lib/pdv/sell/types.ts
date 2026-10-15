import type { Offer } from "@/lib/erp/catalog/types";
import type { ValueOf } from "@/lib/shared/enums";

export const PosSessionStatus = {
  Open: "open",
  Closed: "closed",
} as const;
export type PosSessionStatus = ValueOf<typeof PosSessionStatus>;

export type PosSession = {
  id: string;
  number: number;
  status: PosSessionStatus;
  channel: string;
  fairId: string | null;
  fairName: string | null;
  openedBy: string;
  openerName: string | null;
  openedAt: string;
  closedAt: string | null;
  openingFloatCents: number;
  expectedCashCents: number | null;
  countedCashCents: number | null;
  differenceCents: number | null;
  salesCount: number;
  salesCents: number;
  reopenedCount: number;
  blindCount: boolean;
};

export type PosTotals = {
  salesCount: number;
  salesCents: number;
  cashCents: number;
  suppliesCents: number;
  withdrawalsCents: number;
  expectedCashCents: number;
  byMethod: Record<string, number>;
};

export type PosMovement = {
  id: string;
  kind: "supply" | "withdrawal";
  amountCents: number;
  reason: string;
  createdAt: string;
};

export const sessionCode = (number: number) => `CX-${String(number).padStart(4, "0")}`;

export const CASH_NOTE_THRESHOLD_CENTS = 200;

export type PosVariant = {
  id: string;
  sku: string;
  productName: string;
  label: string;
  priceCents: number;
  available: number;
  categoryId: string | null;
  collectionId: string | null;
  sold: number;
  packId: string | null;
  productId: string;
  supply?: "stock" | "made_to_order";
  offer?: Offer;
};

export type PosMenuCategory = {
  id: string;
  name: string;
  items: number;
  sampleProductId: string | null;
  collections: { id: string; name: string; items: number }[];
};

export type PosSale = {
  id: string;
  number: string;
  createdAt: string;
  status: "confirmed" | "voided";
  customerName: string | null;
  totalCents: number;
  returnedCents: number;
  receivedCents: number;
  toRefundCents: number;
  toCollectCents: number;
  receivableId: string | null;
  payments: Record<string, number>;
};
