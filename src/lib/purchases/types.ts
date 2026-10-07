export type SupplierKind = "printer" | "stationery" | "textile" | "packaging" | "online" | "other";
export const supplierKindLabels: Record<SupplierKind, string> = {
  printer: "Gráfica",
  stationery: "Papelaria",
  textile: "Têxtil",
  packaging: "Embalagens",
  online: "Loja online",
  other: "Outro",
};

export type SupplierStatus = "active" | "inactive";
export const supplierStatusLabels: Record<SupplierStatus, string> = {
  active: "Ativo",
  inactive: "Inativo",
};

export type Supplier = {
  id: string;
  name: string;
  kind: SupplierKind;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  taxId: string | null;
  leadTimeDays: number | null;
  minOrderCents: number | null;
  freeShippingCents: number | null;
  paymentTermsDays: number | null;
  notes: string | null;
  status: SupplierStatus;
  createdAt: string;
};

export type SupplierListItem = Pick<
  Supplier,
  "id" | "name" | "kind" | "email" | "phone" | "leadTimeDays" | "status"
> & { openPurchases: number };

export type SupplierOption = { id: string; name: string; leadTimeDays: number | null };

/** What a supplier sells, as a stock item when there is one. */
export type SupplierItem = {
  id: string;
  supplierId: string;
  supplierName: string | null;
  stockItemId: string | null;
  stockItemName: string | null;
  name: string;
  code: string | null;
  url: string | null;
  unitLabel: string;
  /** Stock units in one purchase unit. */
  unitFactor: number;
  priceCents: number | null;
  lastPriceCents: number | null;
  lastPaidOn: string | null;
  minOrderQty: number | null;
  leadTimeDays: number | null;
  preferred: boolean;
  status: SupplierStatus;
};

/** A material or packaging item that can be bought, with every supplier that sells it. */
export type PurchasableItem = {
  id: string;
  name: string;
  kind: "material" | "packaging";
  unit: string;
  tracked: boolean;
  suppliers: SupplierItem[];
};

export type PurchaseState = "draft" | "ordered" | "partial" | "received" | "cancelled";
export const purchaseStateLabels: Record<PurchaseState, string> = {
  draft: "Rascunho",
  ordered: "Pedida",
  partial: "Parcialmente recebida",
  received: "Recebida",
  cancelled: "Cancelada",
};

export type PlacedVia = "shop" | "phone" | "email" | "online" | "other";
export const placedViaLabels: Record<PlacedVia, string> = {
  shop: "Na loja",
  phone: "Telefone",
  email: "Email",
  online: "Online",
  other: "Outro",
};

export type PurchaseListItem = {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  state: PurchaseState;
  orderedOn: string | null;
  expectedOn: string | null;
  overdue: boolean;
  lineCount: number;
  openLines: number;
  totalCents: number;
};

export type PurchaseLine = {
  id: string;
  lineNo: number;
  stockItemId: string | null;
  stockItemName: string | null;
  tracked: boolean;
  supplierItemId: string | null;
  description: string;
  unitLabel: string;
  unitFactor: number;
  quantity: number;
  unitPriceCents: number | null;
  received: number;
  cancelled: number;
};

export type PurchaseReceipt = {
  id: string;
  receivedOn: string;
  note: string | null;
  reversed: boolean;
  reverseReason: string | null;
  lines: { lineId: string; description: string; quantity: number; unitPriceCents: number | null }[];
};

export type PurchaseInvoice = {
  id: string;
  description: string;
  status: "draft" | "confirmed" | "voided";
  amountCents: number;
};

export type PurchaseDetail = PurchaseListItem & {
  placedVia: PlacedVia | null;
  supplierRef: string | null;
  shippingCents: number;
  notes: string | null;
  cancelReason: string | null;
  version: number;
  lines: PurchaseLine[];
  receipts: PurchaseReceipt[];
  invoices: PurchaseInvoice[];
};

/** What still has to be bought, from the stock and from the "I need to buy this" flags. */
export type Need = {
  itemId: string;
  name: string;
  kind: "material" | "packaging";
  unit: string;
  minQuantity: number;
  tracked: boolean;
  available: number | null;
  incoming: number;
  shortage: number;
  flaggedAt: string | null;
  supplierId: string | null;
  supplierName: string | null;
  supplierItemId: string | null;
  supplierItemName: string | null;
  unitLabel: string;
  unitFactor: number;
  priceCents: number | null;
  /** Purchase units to ask for. */
  suggested: number;
};

/** The line of the purchase form. */
export type LineDraft = {
  key: string;
  stockItemId: string | null;
  supplierItemId: string | null;
  description: string;
  unitLabel: string;
  unitFactor: string;
  quantity: string;
  price: string;
};

export const purchaseStateOf = (status: string, effective: string): PurchaseState =>
  (status === "ordered" ? effective : status) as PurchaseState;
