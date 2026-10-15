import type { Offer } from "@/lib/erp/catalog/types";
import type { ValueOf } from "@/lib/shared/enums";

export const SaleStatus = {
  Confirmed: "confirmed",
  Voided: "voided",
} as const;
export type SaleStatus = ValueOf<typeof SaleStatus>;
export const saleStatusLabels: Record<SaleStatus, string> = {
  [SaleStatus.Confirmed]: "Confirmada",
  [SaleStatus.Voided]: "Anulada",
};

export type ChannelOption = { key: string; name: string };

export type SaleVariant = {
  id: string;
  sku: string;
  productName: string;
  label: string;
  priceCents: number;
  available: number;
};

/** A variation chosen for an attribute (size, colour…), as the sales screen filters by it. */
export type SaleVariantOption = {
  attributeId: string;
  attributeName: string;
  optionId: string;
  optionName: string;
};

/** A sellable variation with what the sales screen needs to filter and sort like a shop. */
export type SaleCatalogVariant = Omit<SaleVariant, "available"> & {
  /** Units left; `null` when the stock is not counted (made to order, or hidden from the viewer). */
  available: number | null;
  /** Only in the order catalog: how the variation is supplied, and its offer. */
  supply?: "stock" | "made_to_order";
  offer?: Offer;
  productId: string;
  categoryId: string;
  categoryName: string;
  collectionId: string | null;
  collectionName: string | null;
  options: SaleVariantOption[];
};

/** What the catalog filters offer for the current search (see `sale_catalog_facets`). */
export type SaleCatalogFacets = {
  categories: { id: string; name: string }[];
  collections: { id: string; name: string }[];
  /** Options by attribute name (Tamanho, Cor…), from what is left after the other filters. */
  options: { attribute: string; names: string[] }[];
};

export type SaleListItem = {
  id: string;
  number: string;
  saleDate: string;
  status: SaleStatus;
  customerName: string | null;
  channel: string;
  channelRef: string | null;
  orderNumber: string | null;
  totalCents: number;
  returnedCents: number;
};

export type SaleItem = {
  id: string;
  lineNo: number;
  /** The variation sold, for its picture; `null` when it no longer exists. */
  variantId: string | null;
  sku: string;
  description: string;
  quantity: number;
  returned: number;
  unitPriceCents: number;
  discountCents: number;
  /** Only filled for people who can see costs. */
  costCents: number | null;
  costQuality: "missing" | "estimated" | "partial" | "actual" | null;
};

export type SaleReturn = {
  id: string;
  reason: string;
  restocked: boolean;
  creditCents: number;
  createdAt: string;
};

export type SaleDetail = {
  id: string;
  number: string;
  saleDate: string;
  status: SaleStatus;
  customer: { id: string; name: string } | null;
  channel: string;
  channelRef: string | null;
  order: { id: string; number: string } | null;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  returnedCents: number;
  zeroReason: string | null;
  voidReason: string | null;
  createdAt: string;
  items: SaleItem[];
  returns: SaleReturn[];
  /** Only for people with costs.view. */
  margin: { costCents: number | null; marginCents: number; provisional: boolean } | null;
};

export const costQualityLabels = {
  missing: "Por apurar",
  estimated: "Estimado",
  partial: "Parcial",
  actual: "Apurado",
} as const;

export const lineNetCents = (
  item: Pick<SaleItem, "quantity" | "unitPriceCents" | "discountCents">,
) => item.quantity * item.unitPriceCents - item.discountCents;
