import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import {
  applySort,
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";

import {
  deleteVariantRows,
  saveGalleryRows,
  saveVariantRow,
  setArtApproval,
  setVariantRowsStatus,
  updateProductRow,
} from "./catalog-writes";
import {
  categoryAttributesSchema,
  cloneProductSchema,
  idSchema,
  listProductsSchema,
  productFormSchema,
  saveProductSchema,
  setProductStatusSchema,
  updateProductSchema,
} from "./schemas";
import type {
  CategoryAttribute,
  Offer,
  Product,
  ProductLink,
  ProductListItem,
  ProductRef,
  ProductStatus,
} from "./types";
import { ALL } from "@/lib/shared/enums";

type Caller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

const hasAction = async (caller: Caller, action: string) =>
  (await caller.supabase.rpc("has_action", { p_action: action })).data === true;

const countOf = (value: unknown) => {
  const first = Array.isArray(value) ? (value[0] as { count?: number } | undefined) : undefined;
  return first?.count ?? 0;
};

const link = (value: unknown): ProductLink | null => {
  const row = (Array.isArray(value) ? value[0] : value) as {
    id: string;
    name: string;
    status: string;
  } | null;
  return row ? { id: row.id, name: row.name, status: row.status } : null;
};

const SELECT =
  "id, name, art_code, description, customization_notes, requires_art_approval, offer, status, product_categories(id, name, status), collections(id, name, status), product_attribute_usage(attribute_id)";

const LIST_SELECT =
  "id, name, art_code, description, customization_notes, requires_art_approval, offer, status, product_categories(id, name, status), collections(id, name, status), product_variants(count)";

const toProduct = (row: Record<string, unknown>): Product => ({
  id: row["id"] as string,
  name: row["name"] as string,
  artCode: row["art_code"] as string,
  description: row["description"] as string | null,
  customizationNotes: row["customization_notes"] as string | null,
  requiresArtApproval: row["requires_art_approval"] === true,
  offer: row["offer"] as Offer,
  status: row["status"] as ProductStatus,
  category: link(row["product_categories"]),
  collection: link(row["collections"]),
  attributeIds: ((row["product_attribute_usage"] ?? []) as { attribute_id: string }[]).map(
    (item) => item.attribute_id,
  ),
});

export const listProducts = createServerFn({ method: "GET" })
  .validator(listProductsSchema)
  .handler(async ({ data }): Promise<Result<Page<ProductListItem>>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const seeVariants = await hasAction(caller, "variants.view");
    const [from, to] = rangeOf(data.page, data.pageSize);

    let query = caller.supabase
      .from("products")
      .select(LIST_SELECT, { count: "exact" })
      .range(from, to);

    if (data.status !== ALL) query = query.eq("status", data.status);
    query = applySort(query, data, { name: "name", offer: "offer", status: "status" })
      .order("name")
      .order("id");
    if (data.categoryId) query = query.eq("category_id", data.categoryId);
    if (data.collectionId) query = query.eq("collection_id", data.collectionId);
    if (data.offer) query = query.eq("offer", data.offer);

    // Search by product name or, for people who can see variations, by SKU.
    const search = cleanSearch(data.search);
    if (search) {
      let skuMatches: string[] = [];
      if (seeVariants) {
        const { data: variants } = await caller.supabase
          .from("product_variants")
          .select("product_id")
          .ilike("sku", `%${search}%`)
          .limit(200);
        skuMatches = [...new Set((variants ?? []).map((row) => row.product_id as string))];
      }
      query = query.or(
        skuMatches.length > 0
          ? `name.ilike.%${search}%,id.in.(${skuMatches.join(",")})`
          : `name.ilike.%${search}%`,
      );
    }

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar os produtos.");

    // Price range of the active variations of the products on this page.
    const ranges = new Map<string, { min: number; max: number }>();
    if (seeVariants && rows.length > 0) {
      const { data: prices } = await caller.supabase
        .from("product_variants")
        .select("product_id, price_cents")
        .eq("status", "active")
        .in(
          "product_id",
          rows.map((row) => row.id as string),
        );
      for (const price of prices ?? []) {
        const id = price.product_id as string;
        const cents = price.price_cents as number;
        const current = ranges.get(id);
        ranges.set(
          id,
          current
            ? { min: Math.min(current.min, cents), max: Math.max(current.max, cents) }
            : { min: cents, max: cents },
        );
      }
    }

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        ...toProduct(row),
        variantCount: seeVariants ? countOf(row.product_variants) : null,
        priceRange: ranges.get(row.id as string) ?? null,
      })),
    };
  });

/** Active categories and collections, for the product form selectors. */
export const listProductFormOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ categories: ProductRef[]; collections: ProductRef[] }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const [categories, collections] = await Promise.all([
      caller.supabase
        .from("product_categories")
        .select("id, name")
        .eq("status", "active")
        .order("name"),
      caller.supabase.from("collections").select("id, name").eq("status", "active").order("name"),
    ]);
    if (categories.error) return fail(categories.error);

    const toRefs = (rows: { id: unknown; name: unknown }[] | null) =>
      (rows ?? []).map((row) => ({ id: row.id as string, name: row.name as string }));
    return { ok: true, categories: toRefs(categories.data), collections: toRefs(collections.data) };
  },
);

/** Every category and collection (not only the active ones), for the list filters. */
export const listProductFilters = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ categories: ProductRef[]; collections: ProductRef[] }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const [categories, collections] = await Promise.all([
      caller.supabase.from("product_categories").select("id, name").order("name"),
      caller.supabase.from("collections").select("id, name").order("name"),
    ]);
    if (categories.error) return fail(categories.error);

    const toRefs = (rows: { id: unknown; name: unknown }[] | null) =>
      (rows ?? []).map((row) => ({ id: row.id as string, name: row.name as string }));
    return { ok: true, categories: toRefs(categories.data), collections: toRefs(collections.data) };
  },
);

/** Active attributes of a category: what a product of that category can use. */
export const listCategoryAttributes = createServerFn({ method: "GET" })
  .validator(categoryAttributesSchema)
  .handler(async ({ data }): Promise<Result<{ attributes: CategoryAttribute[] }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_attributes")
      .select("id, name, required, product_attribute_options(count)")
      .eq("category_id", data.categoryId)
      .eq("status", "active")
      .order("sort_order");
    if (error) return fail(error);

    return {
      ok: true,
      attributes: rows.map((row) => ({
        id: row.id as string,
        name: row.name as string,
        required: row.required as boolean,
        optionCount: countOf(row.product_attribute_options),
      })),
    };
  });

export const getProduct = createServerFn({ method: "GET" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result<{ product: Product; variantCount: number | null }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("products")
      .select(`${SELECT}, product_variants(count)`)
      .eq("id", data.id)
      .maybeSingle();

    if (error) return fail(error, "Não foi possível carregar o produto.");
    if (!row) return { ok: false, message: "Produto não encontrado." };

    const seeVariants = await hasAction(caller, "variants.view");
    return {
      ok: true,
      product: toProduct(row),
      variantCount: seeVariants ? countOf(row.product_variants) : null,
    };
  });

export const createProduct = createServerFn({ method: "POST" })
  .validator(productFormSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("products.create");
    if (!caller) return denied;

    // One transaction: the product (always a draft) and the attributes it uses.
    const { data: id, error } = await caller.supabase.rpc("create_product", {
      p_name: data.name,
      p_category: data.categoryId,
      p_collection: data.collectionId ?? null,
      p_offer: data.offer,
      p_description: data.description ?? null,
      p_notes: data.customizationNotes ?? null,
      p_attribute_ids: data.attributeIds,
    });

    if (error) return fail(error);
    if (data.requiresArtApproval) {
      const flagged = await setArtApproval(caller, id as string, true);
      if (!flagged.ok) return flagged;
    }
    return { ok: true, id: id as string };
  });

export const updateProduct = createServerFn({ method: "POST" })
  .validator(updateProductSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("products.update");
    if (!caller) return denied;
    return updateProductRow(caller, data);
  });

/**
 * Saves a product and everything edited on its page in one request: its fields, its images
 * (when they changed) and its variations. Removals and status changes go as one query each;
 * new variations are created one by one, since each is its own transaction.
 */
export const saveProduct = createServerFn({ method: "POST" })
  .validator(saveProductSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("products.update");
    if (!caller) return denied;

    const variants = data.variants;
    const managesVariants =
      !!variants && (variants.removeIds.length > 0 || variants.statuses.length > 0);
    if (managesVariants && !(await hasAction(caller, "variants.delete"))) return denied;
    if (variants?.added.length && !(await hasAction(caller, "variants.create"))) return denied;

    const { gallery, variants: _variants, ...fields } = data;
    const saved = await updateProductRow(caller, fields);
    if (!saved.ok) return saved;

    const note = "O produto foi salvo, mas nem tudo o resto: ";
    const stop = (message: string) => ({ ok: false, message: note + message }) as const;

    if (gallery) {
      const result = await saveGalleryRows(caller, data.id, gallery);
      if (!result.ok) return stop(result.message);
    }
    if (variants) {
      if (variants.removeIds.length > 0) {
        const result = await deleteVariantRows(caller, variants.removeIds);
        if (!result.ok) return stop(result.message);
      }
      for (const status of ["active", "inactive"] as const) {
        const ids = variants.statuses
          .filter((item) => item.status === status)
          .map((item) => item.id);
        if (ids.length === 0) continue;
        const result = await setVariantRowsStatus(caller, ids, status);
        if (!result.ok) return stop(result.message);
      }
      for (const variant of variants.added) {
        const result = await saveVariantRow(caller, variant);
        if (!result.ok) return stop(`«${variant.sku}»: ${result.message}`);
      }
    }
    return { ok: true };
  });

/** Activating or going back to draft needs `products.update`; archiving needs `products.delete`. */
export const setProductStatus = createServerFn({ method: "POST" })
  .validator(setProductStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["products.update", "products.delete"]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("products")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Produto não encontrado." };
    return { ok: true };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("products.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("products")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error, "Não foi possível excluir o produto.");
    if (!rows?.length) return { ok: false, message: "Produto não encontrado." };
    return { ok: true };
  });

/** A new draft from an existing product: ficha and attributes, optionally gallery and variations (new SKUs). */
export const cloneProduct = createServerFn({ method: "POST" })
  .validator(cloneProductSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("products.create");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("clone_product", {
      p_source: data.id,
      p_name: data.name,
      p_copy_gallery: data.copyGallery,
      p_copy_variants: data.copyVariants,
      p_sku_suffix: data.skuSuffix,
    });
    if (error) return fail(error, "Não foi possível clonar o produto.");
    // The copy keeps the source's choice about the art approval.
    const { data: source } = await caller.supabase
      .from("products")
      .select("requires_art_approval")
      .eq("id", data.id)
      .maybeSingle();
    if (source?.["requires_art_approval"] === true) {
      const flagged = await setArtApproval(caller, id as string, true);
      if (!flagged.ok) return flagged;
    }
    return { ok: true, id: id as string };
  });
