import type { z } from "zod";

import type { requireActionServer } from "@/lib/shared/auth/server-guards";
import { invalid, notFound, fail, type Result } from "@/lib/shared/server-utils";

import type {
  saveVariantSchema,
  structureAttributesSchema,
  updateCategorySchema,
  updateCollectionSchema,
  updateProductSchema,
} from "./schemas";
import { Supply } from "@/lib/erp/catalog/types";
import type { TablesInsert } from "@/lib/shared/supabase/types";

/**
 * The database writes behind the "save" server functions. They take an already authorised
 * `caller`, so one server function can chain several of them in a single request (for example
 * a product, its images and its variations) instead of the page making one call per change.
 */
type Caller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

type Attributes = z.infer<typeof structureAttributesSchema>;

// Categories ----------------------------------------------------------------------------

export async function updateCategoryRow(
  caller: Caller,
  data: z.infer<typeof updateCategorySchema>,
): Promise<Result> {
  const { data: rows, error } = await caller.supabase
    .from("product_categories")
    .update({ name: data.name, description: data.description ?? null })
    .eq("id", data.id)
    .select("id");

  if (error) return fail(error);
  if (!rows?.length) return notFound("Categoria não encontrada.");
  return { ok: true };
}

type StoredOption = {
  id: string;
  name: string;
  short_code: string | null;
  swatch: string | null;
  status: string;
  sort_order: number;
};
type StoredAttribute = {
  id: string;
  name: string;
  required: boolean;
  status: string;
  sort_order: number;
  product_attribute_options: StoredOption[];
};

const partial = "Algumas alterações aos atributos podem já ter sido salvas. ";

/**
 * Makes the attributes and options of a category match the submitted tree: removes what is
 * gone (one delete per table), creates what is new (one insert per table) and updates only the
 * rows that actually changed, storing the submitted order.
 */
export async function applyCategoryStructure(
  caller: Caller,
  categoryId: string,
  attributes: Attributes,
): Promise<Result> {
  const db = caller.supabase;

  const { data: current, error: loadError } = await db
    .from("product_attributes")
    .select(
      "id, name, required, status, sort_order, product_attribute_options(id, name, short_code, swatch, status, sort_order)",
    )
    .eq("category_id", categoryId);
  if (loadError) return fail(loadError, "Não foi possível carregar os atributos.");

  const stored = current as unknown as StoredAttribute[];
  const storedById = new Map(stored.map((item) => [item.id, item]));
  const storedOptions = new Map(
    stored.flatMap((item) => item.product_attribute_options.map((o) => [o.id, o] as const)),
  );
  const keptAttributes = new Set(attributes.flatMap((item) => (item.id ? [item.id] : [])));
  const keptOptions = new Set(
    attributes.flatMap((item) => item.options.flatMap((o) => (o.id ? [o.id] : []))),
  );

  // Removals first, so names and codes freed by them can be reused below.
  const goneOptions = stored
    .filter((item) => keptAttributes.has(item.id))
    .flatMap((item) => item.product_attribute_options.filter((o) => !keptOptions.has(o.id)));
  if (goneOptions.length > 0) {
    const { error } = await db
      .from("product_attribute_options")
      .delete()
      .in(
        "id",
        goneOptions.map((o) => o.id),
      );
    if (error) {
      return fail(
        error,
        `${partial}Não foi possível excluir as opções removidas. Se já foram usadas em variações, inative-as.`,
      );
    }
  }
  const goneAttributes = stored.filter((item) => !keptAttributes.has(item.id));
  if (goneAttributes.length > 0) {
    const { error } = await db
      .from("product_attributes")
      .delete()
      .in(
        "id",
        goneAttributes.map((item) => item.id),
      );
    if (error) {
      return fail(
        error,
        `${partial}Não foi possível excluir os atributos removidos. Se já foram usados em variações, inative-os.`,
      );
    }
  }

  // Attributes: update the changed ones, insert the new ones in one go.
  for (const [index, attribute] of attributes.entries()) {
    const before = attribute.id ? storedById.get(attribute.id) : undefined;
    const values = {
      name: attribute.name,
      required: attribute.required,
      status: attribute.status,
      sort_order: index + 1,
    };
    const changed =
      !!before &&
      (before.name !== values.name ||
        before.required !== values.required ||
        before.status !== values.status ||
        before.sort_order !== values.sort_order);
    if (before && changed) {
      const { error } = await db.from("product_attributes").update(values).eq("id", before.id);
      if (error) return fail(error, `${partial}Não foi possível salvar «${attribute.name}».`);
    }
  }

  const newAttributes = attributes
    .map((attribute, index) => ({ attribute, index }))
    .filter(({ attribute }) => !attribute.id);
  const createdIds = new Map<number, string>();
  if (newAttributes.length > 0) {
    const { data: rows, error } = await db
      .from("product_attributes")
      .insert(
        newAttributes.map(({ attribute, index }) => ({
          category_id: categoryId,
          name: attribute.name,
          required: attribute.required,
          status: attribute.status,
          sort_order: index + 1,
        })),
      )
      .select("id");
    if (error) return fail(error, `${partial}Não foi possível criar os atributos novos.`);
    newAttributes.forEach(({ index }, position) => {
      createdIds.set(index, (rows[position] as { id: string }).id);
    });
  }

  // Options: same idea, across every attribute.
  const newOptions: TablesInsert<"product_attribute_options">[] = [];
  for (const [index, attribute] of attributes.entries()) {
    const attributeId = attribute.id ?? createdIds.get(index);
    if (!attributeId) continue;
    for (const [position, option] of attribute.options.entries()) {
      const values = {
        name: option.name,
        short_code: option.shortCode ?? null,
        swatch: option.swatch ?? null,
        status: option.status,
        sort_order: position + 1,
      };
      const before = option.id ? storedOptions.get(option.id) : undefined;
      if (!before) {
        newOptions.push({ ...values, attribute_id: attributeId });
        continue;
      }
      const changed =
        before.name !== values.name ||
        before.short_code !== values.short_code ||
        before.swatch !== values.swatch ||
        before.status !== values.status ||
        before.sort_order !== values.sort_order;
      if (changed) {
        const { error } = await db
          .from("product_attribute_options")
          .update(values)
          .eq("id", before.id);
        if (error)
          return fail(error, `${partial}Não foi possível salvar a opção «${option.name}».`);
      }
    }
  }
  if (newOptions.length > 0) {
    const { error } = await db.from("product_attribute_options").insert(newOptions);
    if (error) return fail(error, `${partial}Não foi possível criar as opções novas.`);
  }
  return { ok: true };
}

// Collections ---------------------------------------------------------------------------

export async function updateCollectionRow(
  caller: Caller,
  data: z.infer<typeof updateCollectionSchema>,
): Promise<Result> {
  const { data: rows, error } = await caller.supabase
    .from("collections")
    .update({
      name: data.name,
      description: data.description ?? null,
      launch_date: data.launchDate ?? null,
    })
    .eq("id", data.id)
    .select("id");

  if (error) return fail(error);
  if (!rows?.length) return notFound("Coleção não encontrada.");
  return { ok: true };
}

/** Puts the products in a collection, or takes them out of it, with a single update. */
export async function assignProductRows(
  caller: Caller,
  collectionId: string,
  mode: "add" | "remove",
  productIds: string[],
): Promise<Result> {
  const query = caller.supabase
    .from("products")
    .update({ collection_id: mode === "add" ? collectionId : null })
    .in("id", productIds);

  const { data: rows, error } = await (
    mode === "remove" ? query.eq("collection_id", collectionId) : query
  ).select("id");

  if (error) return fail(error);
  if (!rows?.length) return invalid("Nenhum produto foi alterado.");
  return { ok: true };
}

// Products and variations ---------------------------------------------------------------

/** Whether the orders of the product go through the art approval (kept apart from the main RPC). */
export async function setArtApproval(
  caller: Caller,
  productId: string,
  value: boolean,
): Promise<Result> {
  const { error } = await caller.supabase
    .from("products")
    .update({ requires_art_approval: value })
    .eq("id", productId);
  if (error) return fail(error, "Não foi possível salvar a aprovação de arte.");
  return { ok: true };
}

export async function updateProductRow(
  caller: Caller,
  data: z.infer<typeof updateProductSchema>,
): Promise<Result> {
  const { error } = await caller.supabase.rpc("update_product", {
    p_id: data.id,
    p_name: data.name,
    p_category: data.categoryId,
    p_collection: data.collectionId ?? null,
    p_offer: data.offer,
    p_description: data.description ?? null,
    p_notes: data.customizationNotes ?? null,
    p_attribute_ids: data.attributeIds ?? null,
  });
  if (error) return fail(error);
  if (data.requiresArtApproval !== undefined) {
    return setArtApproval(caller, data.id, data.requiresArtApproval);
  }
  return { ok: true };
}

export async function saveGalleryRows(
  caller: Caller,
  productId: string,
  items: { versionId: string; role: "primary" | "gallery"; alt: string; caption: string }[],
): Promise<Result> {
  const { error } = await caller.supabase.rpc("set_product_images", {
    p_product: productId,
    p_items: items.map((item) => ({
      versionId: item.versionId,
      role: item.role,
      alt: item.alt,
      caption: item.caption,
    })),
  });
  if (error) return fail(error, "Não foi possível salvar as imagens.");
  return { ok: true };
}

/** Creates or updates a variation, its options and (when allowed) its cost, in one transaction. */
export async function saveVariantRow(
  caller: Caller,
  data: z.infer<typeof saveVariantSchema>,
): Promise<Result<{ id: string }>> {
  const { data: id, error } = await caller.supabase.rpc("save_variant", {
    p_id: data.id ?? null,
    p_product: data.productId,
    p_sku: data.sku,
    p_option_ids: data.optionIds,
    p_price: data.priceCents,
    p_supply: data.supply,
    p_lead: data.supply === Supply.MadeToOrder ? data.leadTimeDays : null,
    p_status: data.status,
    p_set_cost: data.costCents !== undefined,
    p_cost: data.costCents ?? null,
    p_expected_version: data.version ?? null,
  });
  if (error) return fail(error);
  return { ok: true, id: id };
}

export async function deleteVariantRows(caller: Caller, ids: string[]): Promise<Result> {
  const { data: rows, error } = await caller.supabase
    .from("product_variants")
    .delete()
    .in("id", ids)
    .select("id");
  if (error) return fail(error, "Não foi possível excluir as variações.");
  if (rows.length !== ids.length) return notFound("Variação não encontrada.");
  return { ok: true };
}

export async function setVariantRowsStatus(
  caller: Caller,
  ids: string[],
  status: "active" | "inactive",
): Promise<Result> {
  const { data: rows, error } = await caller.supabase
    .from("product_variants")
    .update({ status })
    .in("id", ids)
    .select("id");
  if (error) return fail(error);
  if (rows.length !== ids.length) return notFound("Variação não encontrada.");
  return { ok: true };
}
