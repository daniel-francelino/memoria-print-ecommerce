import type { Offer, Supply } from "@/lib/erp/catalog/types";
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

export type SaleVariantOption = {
  attributeId: string;
  attributeName: string;
  optionId: string;
  optionName: string;
};

export type SaleCatalogVariant = Omit<SaleVariant, "available"> & {
  available: number | null;
  supply?: Supply;
  offer?: Offer;
  productId: string;
  categoryId: string;
  categoryName: string;
  collectionId: string | null;
  collectionName: string | null;
  options: SaleVariantOption[];
};

export type SaleCatalogFacets = {
  categories: { id: string; name: string }[];
  collections: { id: string; name: string }[];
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
  currency: string;
  returnedCents: number;
};

export type SaleItem = {
  id: string;
  lineNo: number;
  variantId: string | null;
  sku: string;
  description: string;
  quantity: number;
  returned: number;
  unitPriceCents: number;
  discountCents: number;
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
  currency: string;
  returnedCents: number;
  zeroReason: string | null;
  voidReason: string | null;
  createdAt: string;
  items: SaleItem[];
  returns: SaleReturn[];
  margin: { costCents: number | null; marginCents: number | null; provisional: boolean } | null;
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
