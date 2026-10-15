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

/** Above this difference (in cents) closing needs a note. Keep in sync with pos_close_session. */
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
  /** Already sold in this session: the best sellers come first. */
  sold: number;
  /** At a fair: the packing item that a reinforcement needs. */
  packId: string | null;
  /** For the thumbnail when the variation has no picture of its own. */
  productId: string;
  /** Only on "Sob encomenda" lines, which may be made to order and cannot be sold directly. */
  supply?: "stock" | "made_to_order";
  offer?: Offer;
};

/** The menu of the sell screen: categories first, then the collections inside the chosen one. */
export type PosMenuCategory = {
  id: string;
  name: string;
  items: number;
  /** A product to illustrate the category (its picture). */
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
  /** Money received that the shop now owes back (after a void or a return). */
  toRefundCents: number;
  toCollectCents: number;
  receivableId: string | null;
  /** Net received by method (receipts minus refunds). */
  payments: Record<string, number>;
};
