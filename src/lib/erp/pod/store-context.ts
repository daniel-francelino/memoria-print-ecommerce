import { z } from "zod";
import type { Caller } from "@/lib/shared/auth/server-guards";
import { notFound, parseOutput, fail, type Failure } from "@/lib/shared/server-utils";
import { PodLinkStatus } from "@/lib/erp/pod/types";
import { StoreTable, storeTable, type UntypedQuery } from "@/lib/erp/pod/store-db-untyped";
import {
  storeDescriptionHash,
  type StoreImageRow,
  type StoreProductContext,
  type StoreRowRef,
  type StoreVariantRef,
  type StoreVariantRow,
} from "@/lib/erp/pod/store-lifecycle";
import { StoreState } from "@/lib/erp/pod/store-transitions";
import type {
  StoreEventView,
  StoreProductView,
  StoreVariantView,
} from "@/lib/erp/pod/store-view-types";
import { deriveNeedsUpdate } from "@/lib/erp/pod/store-needs-update";

const LOAD_FAILED = "Não foi possível carregar o produto da loja Gelato.";
const PRODUCT_LOAD_FAILED = "Não foi possível carregar o produto.";
const STORE_ROWS_LIMIT = 20;
const STORE_EVENTS_LIMIT = 30;

export const STORE_PRODUCT_COLUMNS =
  "id, product_id, template_id, store_id, image_version_id, correlation_tag, gelato_product_id, state, op, op_lease_expires_at, gelato_status, links_synced, pushed_title, pushed_description_hash, last_error_code, last_observed_at, last_webhook_at, version, created_at, updated_at";
export const STORE_VARIANT_COLUMNS =
  "id, store_product_id, variant_id, link_id, template_variant_id, expected_product_uid, gelato_variant_id, product_uid, connection_status";
const STORE_EVENT_COLUMNS =
  "id, store_product_id, action, from_state, to_state, outcome, code, reason, gelato_status, created_at";

const storeProductRow = z.object({
  id: z.string().uuid(),
  product_id: z.string().uuid(),
  template_id: z.string(),
  store_id: z.string(),
  image_version_id: z.string().uuid(),
  correlation_tag: z.string(),
  gelato_product_id: z.string().nullable(),
  state: z.nativeEnum(StoreState),
  op: z.string().nullable(),
  op_lease_expires_at: z.string().nullable(),
  gelato_status: z.string().nullable(),
  links_synced: z.boolean(),
  pushed_title: z.string().nullable(),
  pushed_description_hash: z.string().nullable(),
  last_error_code: z.string().nullable(),
  last_observed_at: z.string().nullable(),
  last_webhook_at: z.string().nullable(),
  version: z.number().int(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type StoreProductDbRow = z.infer<typeof storeProductRow>;

const storeVariantRow = z.object({
  id: z.string().uuid(),
  store_product_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  link_id: z.string().uuid().nullable(),
  template_variant_id: z.string(),
  expected_product_uid: z.string(),
  gelato_variant_id: z.string().nullable(),
  product_uid: z.string().nullable(),
  connection_status: z.string().nullable(),
});
export type StoreVariantDbRow = z.infer<typeof storeVariantRow>;

const storeEventRow = z.object({
  id: z.union([z.number(), z.string()]),
  store_product_id: z.string().uuid(),
  action: z.string(),
  from_state: z.string().nullable(),
  to_state: z.string().nullable(),
  outcome: z.string(),
  code: z.string().nullable(),
  reason: z.string().nullable(),
  gelato_status: z.string().nullable(),
  created_at: z.string(),
});

const imageRow = z.object({
  version_id: z.string().uuid(),
  role: z.string(),
  sort_order: z.number(),
  media_versions: z
    .object({
      id: z.string().uuid(),
      mime: z.string(),
      width: z.number().nullable(),
      height: z.number().nullable(),
      storage_key: z.string(),
      thumb_key: z.string().nullable(),
    })
    .nullable(),
});

const variantQueryRow = z.object({
  id: z.string().uuid(),
  supply: z.string(),
  product_variant_options: z.array(
    z.object({
      product_attributes: z.object({ name: z.string() }).nullable(),
      product_attribute_options: z.object({ name: z.string() }).nullable(),
    }),
  ),
});

const linkRow = z.object({
  variant_id: z.string().uuid(),
  provider: z.string(),
  product_uid: z.string(),
});

const productRow = z.object({ name: z.string(), description: z.string().nullable() });

type Loaded<T> = { ok: true; value: T } | Failure;

async function run(query: UntypedQuery, fallback: string): Promise<Loaded<unknown>> {
  const { data, error } = await query;
  if (error) return fail(error, fallback);
  return { ok: true, value: data };
}

export async function loadImageRows(
  caller: Pick<Caller, "supabase">,
  productId: string,
): Promise<Loaded<StoreImageRow[]>> {
  const { data, error } = await caller.supabase
    .from("product_images")
    .select(
      "version_id, role, sort_order, media_versions(id, mime, width, height, storage_key, thumb_key)",
    )
    .eq("product_id", productId)
    .order("sort_order")
    .limit(20);
  if (error) return fail(error, PRODUCT_LOAD_FAILED);
  const parsed = parseOutput(z.array(imageRow), data ?? [], PRODUCT_LOAD_FAILED);
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    value: parsed.value.flatMap((row) =>
      row.media_versions
        ? [
            {
              versionId: row.version_id,
              role: row.role,
              sortOrder: row.sort_order,
              mime: row.media_versions.mime,
              widthPx: row.media_versions.width,
              heightPx: row.media_versions.height,
              storageKey: row.media_versions.storage_key,
              thumbKey: row.media_versions.thumb_key,
            },
          ]
        : [],
    ),
  };
}

export async function loadProductContext(
  caller: Pick<Caller, "supabase">,
  input: { productId: string; templateId: string; variantIds: readonly string[] },
): Promise<Loaded<StoreProductContext>> {
  const { data: product, error } = await caller.supabase
    .from("products")
    .select("name, description")
    .eq("id", input.productId)
    .maybeSingle();
  if (error) return fail(error, PRODUCT_LOAD_FAILED);
  if (!product) return notFound("Produto não encontrado.");
  const parsedProduct = parseOutput(productRow, product, PRODUCT_LOAD_FAILED);
  if (!parsedProduct.ok) return parsedProduct;

  const images = await loadImageRows(caller, input.productId);
  if (!images.ok) return images;

  const { data: variantData, error: variantError } = await caller.supabase
    .from("product_variants")
    .select(
      "id, supply, product_variant_options(product_attributes(name), product_attribute_options(name))",
    )
    .eq("product_id", input.productId)
    .in("id", [...input.variantIds]);
  if (variantError) return fail(variantError, PRODUCT_LOAD_FAILED);
  const parsedVariants = parseOutput(
    z.array(variantQueryRow),
    variantData ?? [],
    PRODUCT_LOAD_FAILED,
  );
  if (!parsedVariants.ok) return parsedVariants;

  const { data: linkData, error: linkError } = await caller.supabase
    .from("pod_variant_links")
    .select("variant_id, provider, product_uid")
    .in("variant_id", [...input.variantIds])
    .neq("status", PodLinkStatus.Retired);
  if (linkError) return fail(linkError, PRODUCT_LOAD_FAILED);
  const parsedLinks = parseOutput(z.array(linkRow), linkData ?? [], PRODUCT_LOAD_FAILED);
  if (!parsedLinks.ok) return parsedLinks;

  const existing = await run(
    storeTable(caller.supabase, StoreTable.Products)
      .select("state")
      .eq("product_id", input.productId)
      .eq("template_id", input.templateId),
    LOAD_FAILED,
  );
  if (!existing.ok) return existing;
  const parsedExisting = parseOutput(
    z.array(z.object({ state: z.string() })),
    existing.value ?? [],
    LOAD_FAILED,
  );
  if (!parsedExisting.ok) return parsedExisting;
  const alreadyCreated = parsedExisting.value.some(
    (row) => row.state !== StoreState.CreateFailed && row.state !== StoreState.Deleted,
  );

  const variants: StoreVariantRow[] = parsedVariants.value.map((row) => {
    const link = parsedLinks.value.find((item) => item.variant_id === row.id);
    return {
      variantId: row.id,
      supply: row.supply,
      options: row.product_variant_options.flatMap((item) => {
        const attribute = item.product_attributes?.name;
        const option = item.product_attribute_options?.name;
        return attribute && option ? [{ attribute, option }] : [];
      }),
      link: link ? { provider: link.provider, productUid: link.product_uid } : null,
    };
  });

  return {
    ok: true,
    value: {
      title: parsedProduct.value.name,
      description: parsedProduct.value.description,
      images: images.value,
      variants,
      alreadyCreated,
    },
  };
}

export const toRowRef = (row: StoreProductDbRow): StoreRowRef => ({
  id: row.id,
  version: row.version,
  state: row.state,
  templateId: row.template_id,
  correlationTag: row.correlation_tag,
  gelatoProductId: row.gelato_product_id,
  op: row.op,
  opLeaseExpiresAt: row.op_lease_expires_at,
  linksSynced: row.links_synced,
});

export const toVariantRef = (row: StoreVariantDbRow): StoreVariantRef => ({
  templateVariantId: row.template_variant_id,
  expectedProductUid: row.expected_product_uid,
  gelatoVariantId: row.gelato_variant_id,
  productUid: row.product_uid,
});

export async function loadStoreRow(
  caller: Pick<Caller, "supabase">,
  id: string,
): Promise<Loaded<{ row: StoreProductDbRow; variants: StoreVariantDbRow[] }>> {
  const rows = await run(
    storeTable(caller.supabase, StoreTable.Products)
      .select(STORE_PRODUCT_COLUMNS)
      .eq("id", id)
      .maybeSingle(),
    LOAD_FAILED,
  );
  if (!rows.ok) return rows;
  if (rows.value === null || rows.value === undefined) {
    return notFound("Produto da loja Gelato não encontrado.");
  }
  const row = parseOutput(storeProductRow, rows.value, LOAD_FAILED);
  if (!row.ok) return row;
  const variants = await run(
    storeTable(caller.supabase, StoreTable.Variants)
      .select(STORE_VARIANT_COLUMNS)
      .eq("store_product_id", id)
      .order("template_variant_id"),
    LOAD_FAILED,
  );
  if (!variants.ok) return variants;
  const parsed = parseOutput(z.array(storeVariantRow), variants.value ?? [], LOAD_FAILED);
  if (!parsed.ok) return parsed;
  return { ok: true, value: { row: row.value, variants: parsed.value } };
}

export async function loadStoreViews(
  caller: Pick<Caller, "supabase">,
  productId: string,
): Promise<Loaded<StoreProductView[]>> {
  const rowsResult = await run(
    storeTable(caller.supabase, StoreTable.Products)
      .select(STORE_PRODUCT_COLUMNS)
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(STORE_ROWS_LIMIT),
    LOAD_FAILED,
  );
  if (!rowsResult.ok) return rowsResult;
  const rows = parseOutput(z.array(storeProductRow), rowsResult.value ?? [], LOAD_FAILED);
  if (!rows.ok) return rows;
  if (rows.value.length === 0) return { ok: true, value: [] };
  const ids = rows.value.map((row) => row.id);

  const [variantsResult, eventsResult] = await Promise.all([
    run(
      storeTable(caller.supabase, StoreTable.Variants)
        .select(STORE_VARIANT_COLUMNS)
        .in("store_product_id", ids)
        .order("template_variant_id"),
      LOAD_FAILED,
    ),
    run(
      storeTable(caller.supabase, StoreTable.Events)
        .select(STORE_EVENT_COLUMNS)
        .in("store_product_id", ids)
        .order("id", { ascending: false })
        .limit(STORE_EVENTS_LIMIT),
      LOAD_FAILED,
    ),
  ]);
  if (!variantsResult.ok) return variantsResult;
  if (!eventsResult.ok) return eventsResult;
  const variants = parseOutput(z.array(storeVariantRow), variantsResult.value ?? [], LOAD_FAILED);
  if (!variants.ok) return variants;
  const events = parseOutput(z.array(storeEventRow), eventsResult.value ?? [], LOAD_FAILED);
  if (!events.ok) return events;

  const { data: product, error } = await caller.supabase
    .from("products")
    .select("name, description")
    .eq("id", productId)
    .maybeSingle();
  if (error) return fail(error, PRODUCT_LOAD_FAILED);
  if (!product) return notFound("Produto não encontrado.");
  const parsedProduct = parseOutput(productRow, product, PRODUCT_LOAD_FAILED);
  if (!parsedProduct.ok) return parsedProduct;
  const images = await loadImageRows(caller, productId);
  if (!images.ok) return images;
  const attached = images.value.map((image) => image.versionId);
  const currentHash = await storeDescriptionHash(
    parsedProduct.value.description,
    parsedProduct.value.name,
  );

  return {
    ok: true,
    value: rows.value.map((row): StoreProductView => {
      const rowVariants: StoreVariantView[] = variants.value
        .filter((item) => item.store_product_id === row.id)
        .map((item) => ({
          id: item.id,
          variantId: item.variant_id,
          linkId: item.link_id,
          templateVariantId: item.template_variant_id,
          expectedProductUid: item.expected_product_uid,
          productUid: item.product_uid,
          gelatoVariantId: item.gelato_variant_id,
          connectionStatus: item.connection_status ?? "pending",
        }));
      const rowEvents: StoreEventView[] = events.value
        .filter((item) => item.store_product_id === row.id)
        .map((item) => ({
          action: item.action,
          fromState: item.from_state,
          toState: item.to_state,
          outcome: item.outcome,
          code: item.code,
          reason: item.reason,
          gelatoStatus: item.gelato_status,
          createdAt: item.created_at,
        }));
      return {
        id: row.id,
        productId: row.product_id,
        templateId: row.template_id,
        state: row.state,
        op: row.op,
        opLeaseExpiresAt: row.op_lease_expires_at,
        gelatoProductId: row.gelato_product_id,
        gelatoStatus: row.gelato_status,
        linksSynced: row.links_synced,
        lastErrorCode: row.last_error_code,
        lastObservedAt: row.last_observed_at,
        lastWebhookAt: row.last_webhook_at,
        imageVersionId: row.image_version_id,
        version: row.version,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        needsUpdate: deriveNeedsUpdate({
          state: row.state,
          currentTitle: parsedProduct.value.name.trim(),
          pushedTitle: row.pushed_title,
          currentDescriptionHash: currentHash,
          pushedDescriptionHash: row.pushed_description_hash,
          chosenImageVersionId: row.image_version_id,
          attachedImageVersionIds: attached,
        }),
        variants: rowVariants,
        events: rowEvents,
      };
    }),
  };
}
