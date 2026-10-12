import type { ValueOf } from "@/lib/enums";

export const ActiveStatus = {
  Active: "active",
  Inactive: "inactive",
} as const;
export type ActiveStatus = ValueOf<typeof ActiveStatus>;
export const CollectionStatus = {
  Draft: "draft",
  Active: "active",
  Archived: "archived",
} as const;
export type CollectionStatus = ValueOf<typeof CollectionStatus>;
export const ProductStatus = {
  Draft: "draft",
  Active: "active",
  Archived: "archived",
} as const;
export type ProductStatus = ValueOf<typeof ProductStatus>;
export const Offer = {
  Authorial: "authorial",
  Custom: "custom",
  Resale: "resale",
} as const;
export type Offer = ValueOf<typeof Offer>;
export const Supply = {
  Stock: "stock",
  MadeToOrder: "made_to_order",
} as const;
export type Supply = ValueOf<typeof Supply>;

export const activeStatusLabels: Record<ActiveStatus, string> = {
  [ActiveStatus.Active]: "Ativa",
  [ActiveStatus.Inactive]: "Inativa",
};
export const collectionStatusLabels: Record<CollectionStatus, string> = {
  [CollectionStatus.Draft]: "Rascunho",
  [CollectionStatus.Active]: "Ativa",
  [CollectionStatus.Archived]: "Arquivada",
};
export const productStatusLabels: Record<ProductStatus, string> = {
  [ProductStatus.Draft]: "Rascunho",
  [ProductStatus.Active]: "Ativo",
  [ProductStatus.Archived]: "Arquivado",
};
export const offerLabels: Record<Offer, string> = {
  [Offer.Authorial]: "Autoral",
  [Offer.Custom]: "Personalizada",
  [Offer.Resale]: "Revenda",
};
export const supplyLabels: Record<Supply, string> = {
  [Supply.Stock]: "Em estoque",
  [Supply.MadeToOrder]: "Por encomenda",
};

export type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: ActiveStatus;
  attributeCount: number;
  /** `null` when the user cannot see products. */
  productCount: number | null;
};

export type AttributeOption = {
  id: string;
  attributeId: string;
  name: string;
  shortCode: string | null;
  swatch: string | null;
  status: ActiveStatus;
};

export type Attribute = {
  id: string;
  categoryId: string;
  name: string;
  required: boolean;
  status: ActiveStatus;
  options: AttributeOption[];
};

export type CategoryDetail = Omit<Category, "attributeCount"> & { attributes: Attribute[] };

export type Collection = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  launchDate: string | null;
  status: CollectionStatus;
  /** `null` when the user cannot see products. */
  productCount: number | null;
};

export type ProductRef = { id: string; name: string };

/** Category or collection of a product, with its status (it may have been inactivated). */
export type ProductLink = ProductRef & { status: string };

export type Product = {
  id: string;
  name: string;
  /** Generated with the product, never changes: the ARTE part of the SKUs. */
  artCode: string;
  description: string | null;
  customizationNotes: string | null;
  /** The orders of this product follow the art approval flow before production. */
  requiresArtApproval: boolean;
  offer: Offer;
  status: ProductStatus;
  category: ProductLink | null;
  collection: ProductLink | null;
  /** Attributes the product uses to tell its variations apart. */
  attributeIds: string[];
};

export type ProductListItem = Product & {
  /** `null` when the user cannot see variations. */
  variantCount: number | null;
  /** Price range of the active variations; `null` when hidden or when there are none. */
  priceRange: { min: number; max: number } | null;
};

/** Attribute of a category offered when choosing what a product uses. */
export type CategoryAttribute = {
  id: string;
  name: string;
  required: boolean;
  optionCount: number;
};

export type Variant = {
  id: string;
  productId: string;
  productName: string;
  productStatus: ProductStatus;
  sku: string;
  /** Names of the chosen options, in attribute order (e.g. "A4 / Mate"). */
  label: string;
  optionIds: string[];
  priceCents: number;
  /** `undefined` when the user cannot see costs; `null` when the cost is unknown. */
  costCents?: number | null;
  supply: Supply;
  leadTimeDays: number | null;
  status: ActiveStatus;
  version: number;
};

export type VariantAttribute = {
  id: string;
  name: string;
  required: boolean;
  options: { id: string; name: string; shortCode: string | null; status: ActiveStatus }[];
};

export type VariantChange = {
  id: number;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  changedAt: string;
};
