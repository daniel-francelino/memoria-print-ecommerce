import type { Offer } from "@/lib/erp/catalog/types";
import type { SaleCatalogVariant, SaleVariantOption } from "./types";

/** A row of `search_sale_variants` / `search_fair_variants`. */
export const toSaleCatalogVariant = (row: Record<string, unknown>): SaleCatalogVariant => ({
  id: row["id"] as string,
  sku: row["sku"] as string,
  productId: row["product_id"] as string,
  productName: row["product_name"] as string,
  label: row["label"] as string,
  priceCents: Number(row["price_cents"] ?? 0),
  available:
    row["available"] === null || row["available"] === undefined ? null : Number(row["available"]),
  ...(row["supply"] ? { supply: row["supply"] as "stock" | "made_to_order" } : {}),
  ...(row["offer"] ? { offer: row["offer"] as Offer } : {}),
  categoryId: row["category_id"] as string,
  categoryName: row["category_name"] as string,
  collectionId: (row["collection_id"] as string | null) ?? null,
  collectionName: (row["collection_name"] as string | null) ?? null,
  options: (row["options"] ?? []) as SaleVariantOption[],
});
