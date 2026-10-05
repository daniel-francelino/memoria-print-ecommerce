import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/auth/server-guards";
import { cleanSearch, denied, fail, rangeOf, type Page, type Result } from "@/lib/server-utils";

import { idSchema, listVariantsSchema, saveVariantSchema, setVariantStatusSchema } from "./schemas";
import type {
  ActiveStatus,
  ProductRef,
  ProductStatus,
  Supply,
  Variant,
  VariantAttribute,
  VariantChange,
} from "./types";

type Caller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

const hasAction = async (caller: Caller, action: string) =>
  (await caller.supabase.rpc("has_action", { p_action: action })).data === true;

type RawVariantOption = {
  option_id: string;
  product_attributes: { name: string; sort_order: number } | null;
  product_attribute_options: { name: string } | null;
};

const SELECT =
  "id, product_id, sku, price_cents, supply, lead_time_days, status, version, products(id, name, status), product_variant_options(option_id, product_attributes(name, sort_order), product_attribute_options(name)), product_variant_costs(cost_cents)";

/** Option names in attribute order, e.g. "A4 / Mate"; "Padrão" when there are no options. */
const labelOf = (options: RawVariantOption[]) =>
  options.length === 0
    ? "Padrão"
    : [...options]
        .sort(
          (a, b) =>
            (a.product_attributes?.sort_order ?? 0) - (b.product_attributes?.sort_order ?? 0),
        )
        .map((option) => option.product_attribute_options?.name ?? "")
        .join(" / ");

const toVariant = (row: Record<string, unknown>, seeCosts: boolean): Variant => {
  const product = (Array.isArray(row["products"]) ? row["products"][0] : row["products"]) as {
    id: string;
    name: string;
    status: ProductStatus;
  } | null;
  const options = (row["product_variant_options"] ?? []) as RawVariantOption[];
  const costs = row["product_variant_costs"] as
    { cost_cents: number } | { cost_cents: number }[] | null;
  const cost = Array.isArray(costs) ? costs[0] : costs;

  return {
    id: row["id"] as string,
    productId: row["product_id"] as string,
    productName: product?.name ?? "",
    productStatus: (product?.status ?? "draft") as ProductStatus,
    sku: row["sku"] as string,
    label: labelOf(options),
    optionIds: options.map((option) => option.option_id),
    priceCents: row["price_cents"] as number,
    // Costs are hidden by RLS; `undefined` tells the UI the user may not see them at all.
    ...(seeCosts ? { costCents: cost?.cost_cents ?? null } : {}),
    supply: row["supply"] as Supply,
    leadTimeDays: row["lead_time_days"] as number | null,
    status: row["status"] as ActiveStatus,
    version: row["version"] as number,
  };
};

export const listVariants = createServerFn({ method: "GET" })
  .validator(listVariantsSchema)
  .handler(async ({ data }): Promise<Result<Page<Variant> & { canSeeCosts: boolean }>> => {
    const caller = await requireActionServer("variants.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("product_variants")
      .select(SELECT, { count: "exact" })
      .order("sku_key")
      .range(from, to);

    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.supply !== "all") query = query.eq("supply", data.supply);
    if (data.productId) query = query.eq("product_id", data.productId);
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("sku", `%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as variações.");

    const seeCosts = await hasAction(caller, "costs.view");
    return {
      ok: true,
      total: count ?? 0,
      canSeeCosts: seeCosts,
      rows: rows.map((row) => toVariant(row, seeCosts)),
    };
  });

/** Products offered when creating a variation (anything that is not archived). */
export const listProductsForVariants = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ products: ProductRef[] }>> => {
    const caller = await requireActionServer("variants.view");
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("products")
      .select("id, name")
      .neq("status", "archived")
      .order("name")
      .limit(200);
    if (error) return fail(error);
    return {
      ok: true,
      products: data.map((row) => ({ id: row.id as string, name: row.name as string })),
    };
  },
);

/** Attributes and options of a product's category, for the variation form. */
export const getVariantAttributes = createServerFn({ method: "GET" })
  .validator(idSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ product: ProductRef & { status: ProductStatus }; attributes: VariantAttribute[] }>
    > => {
      const caller = await requireActionServer("variants.view");
      if (!caller) return denied;

      const { data: product, error } = await caller.supabase
        .from("products")
        .select(
          "id, name, status, product_attribute_usage(product_attributes(id, name, required, status, sort_order, product_attribute_options(id, name, short_code, status, sort_order)))",
        )
        .eq("id", data.id)
        .maybeSingle();

      if (error) return fail(error);
      if (!product) return { ok: false, message: "Produto não encontrado." };

      type RawAttr = {
        id: string;
        name: string;
        required: boolean;
        status: ActiveStatus;
        sort_order: number;
        product_attribute_options: {
          id: string;
          name: string;
          short_code: string | null;
          status: ActiveStatus;
          sort_order: number;
        }[];
      };
      // Only the attributes this product uses (chosen on its ficha).
      const used = (product.product_attribute_usage ?? []) as unknown as {
        product_attributes: RawAttr | null;
      }[];

      const attributes = used
        .map((item) => item.product_attributes)
        .filter((attribute): attribute is RawAttr => attribute !== null)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((attribute) => ({
          id: attribute.id,
          name: attribute.name,
          required: attribute.required,
          options: [...attribute.product_attribute_options]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((option) => ({
              id: option.id,
              name: option.name,
              shortCode: option.short_code,
              status: option.status,
            })),
          status: attribute.status,
        }))
        .filter((attribute) => attribute.status === "active" || attribute.options.length > 0)
        .map(({ status: _status, ...attribute }) => attribute);

      return {
        ok: true,
        product: {
          id: product.id as string,
          name: product.name as string,
          status: product.status as ProductStatus,
        },
        attributes,
      };
    },
  );

export const getVariant = createServerFn({ method: "GET" })
  .validator(idSchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ variant: Variant; changes: VariantChange[]; canSeeCosts: boolean }>> => {
      const caller = await requireActionServer("variants.view");
      if (!caller) return denied;

      const { data: row, error } = await caller.supabase
        .from("product_variants")
        .select(SELECT)
        .eq("id", data.id)
        .maybeSingle();

      if (error) return fail(error, "Não foi possível carregar a variação.");
      if (!row) return { ok: false, message: "Variação não encontrada." };

      const seeCosts = await hasAction(caller, "costs.view");
      const { data: changes } = await caller.supabase
        .from("product_variant_changes")
        .select("id, field, old_value, new_value, changed_at")
        .eq("variant_id", data.id)
        .order("changed_at", { ascending: false })
        .limit(30);

      return {
        ok: true,
        canSeeCosts: seeCosts,
        variant: toVariant(row, seeCosts),
        changes: (changes ?? []).map((change) => ({
          id: change.id as number,
          field: change.field as string,
          oldValue: change.old_value as string | null,
          newValue: change.new_value as string | null,
          changedAt: change.changed_at as string,
        })),
      };
    },
  );

/** Creates or updates a variation, its options and (when allowed) its cost, in one transaction. */
export const saveVariant = createServerFn({ method: "POST" })
  .validator(saveVariantSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(data.id ? "variants.update" : "variants.create");
    if (!caller) return denied;

    const { data: id, error } = await caller.supabase.rpc("save_variant", {
      p_id: data.id ?? null,
      p_product: data.productId,
      p_sku: data.sku,
      p_option_ids: data.optionIds,
      p_price: data.priceCents,
      p_supply: data.supply,
      p_lead: data.supply === "made_to_order" ? data.leadTimeDays : null,
      p_status: data.status,
      p_set_cost: data.costCents !== undefined,
      p_cost: data.costCents ?? null,
      p_expected_version: data.version ?? null,
    });

    if (error) return fail(error);
    return { ok: true, id: id as string };
  });

/** Inactivating and reactivating needs `variants.delete` (enforced again by the database). */
export const setVariantStatus = createServerFn({ method: "POST" })
  .validator(setVariantStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("variants.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_variants")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Variação não encontrada." };
    return { ok: true };
  });

export const deleteVariant = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("variants.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_variants")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error, "Não foi possível eliminar a variação.");
    if (!rows?.length) return { ok: false, message: "Variação não encontrada." };
    return { ok: true };
  });
