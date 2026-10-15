import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { signUrls } from "@/lib/shared/media/signing";
import { invalid, denied, fail, rangeOf, type Page, type Result } from "@/lib/shared/server-utils";

import {
  listShowcaseProductsSchema,
  reorderListingsSchema,
  saveCollectionListingSchema,
  saveProductListingSchema,
  setListingPublishedSchema,
  setListingsPublishedSchema,
  showcaseItemSchema,
} from "@/lib/shared/content/schemas";
import type {
  ShowcaseCollection,
  ShowcaseProduct,
  ShowcaseProductRow,
} from "@/lib/shared/content/types";

type VersionRow = {
  id: string;
  thumb_key: string | null;
  display_key: string | null;
  storage_key: string;
  width: number | null;
  height: number | null;
};

export type VersionPicture = {
  thumbUrl: string | null;
  displayUrl: string | null;
  width: number | null;
  height: number | null;
};

/** Temporary links (thumbnail and display size) for library versions, by version id. */
export const versionPictures = async (
  caller: Caller,
  ids: (string | null | undefined)[],
): Promise<Record<string, VersionPicture>> => {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return {};
  const { data, error } = await caller.supabase
    .from("media_versions")
    .select("id, thumb_key, display_key, storage_key, width, height")
    .in("id", unique);
  if (error || !data) return {};
  const rows = data as VersionRow[];
  const urls = await signUrls(
    caller,
    rows.flatMap((row) => [row.thumb_key, row.display_key, row.storage_key]),
  );
  return Object.fromEntries(
    rows.map((row) => [
      row.id,
      {
        thumbUrl:
          urls.get(row.thumb_key ?? "") ??
          urls.get(row.display_key ?? "") ??
          urls.get(row.storage_key) ??
          null,
        displayUrl: urls.get(row.display_key ?? "") ?? urls.get(row.storage_key) ?? null,
        width: row.width,
        height: row.height,
      },
    ]),
  );
};

const loadCollections = async (caller: Caller) => {
  const { data, error } = await caller.supabase.rpc("site_showcase_collections");
  if (error) return { error };
  return {
    collections: ((data ?? []) as { item: ShowcaseCollection }[]).map((row) => row.item),
  };
};

/**
 * Collections of the showcase: every ERP-active collection, plus those still on the site after
 * leaving the ERP. Few by nature, so they come in one go (on the site first, in their order).
 */
export const listShowcaseCollections = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ collections: ShowcaseCollection[] }>> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const result = await loadCollections(caller);
    if ("error" in result) return fail(result.error, "Não foi possível carregar as coleções.");
    const pictures = await versionPictures(
      caller,
      result.collections.map((item) => item.coverVersionId),
    );
    return {
      ok: true,
      collections: result.collections.map((item) => ({
        ...item,
        coverUrl: item.coverVersionId ? (pictures[item.coverVersionId]?.thumbUrl ?? null) : null,
      })),
    };
  },
);

const toProductRows = async (caller: Caller, data: unknown) => {
  const list = (data ?? []) as { item: ShowcaseProductRow; total: number }[];
  const pictures = await versionPictures(
    caller,
    list.map((row) => row.item.imageVersionId),
  );
  return {
    total: Number(list[0]?.total ?? 0),
    rows: list.map(({ item }) => ({
      ...item,
      imageUrl: item.imageVersionId ? (pictures[item.imageVersionId]?.thumbUrl ?? null) : null,
    })),
  };
};

export const listShowcaseProducts = createServerFn({ method: "GET" })
  .validator(listShowcaseProductsSchema)
  .handler(async ({ data }): Promise<Result<Page<ShowcaseProductRow>>> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const [from] = rangeOf(data.page, data.pageSize);
    const { data: rows, error } = await caller.supabase.rpc("site_showcase_products", {
      p_search: data.search ?? null,
      p_collection: data.collection && data.collection !== "none" ? data.collection : null,
      p_no_collection: data.collection === "none",
      p_category: null,
      p_offer: data.offer ?? null,
      p_state: data.state,
      p_limit: data.pageSize,
      p_offset: from,
    });
    if (error) return fail(error, "Não foi possível carregar os produtos.");
    return {
      ok: true,
      page: data.page,
      pageSize: data.pageSize,
      ...(await toProductRows(caller, rows)),
    };
  });

export type CoverChoice = VersionPicture & {
  versionId: string;
  /** Where the image comes from: the ERP cover or a product of the collection. */
  source: string;
};

/**
 * One collection of the showcase, its products (to order them) and the images that can be its
 * cover: the ERP cover and the images of its products.
 */
export const getShowcaseCollection = createServerFn({ method: "GET" })
  .validator(showcaseItemSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{
        collection: ShowcaseCollection;
        products: ShowcaseProductRow[];
        covers: CoverChoice[];
      }>
    > => {
      const caller = await requireActionServer("site.catalog");
      if (!caller) return denied;

      const [collections, products, erpCover, images] = await Promise.all([
        loadCollections(caller),
        caller.supabase.rpc("site_showcase_products", {
          p_search: null,
          p_collection: data.id,
          p_no_collection: false,
          p_category: null,
          p_offer: null,
          p_state: "all",
          p_limit: 100,
          p_offset: 0,
        }),
        caller.supabase
          .from("collection_covers")
          .select("version_id")
          .eq("collection_id", data.id)
          .maybeSingle(),
        caller.supabase
          .from("product_images")
          .select("version_id, role, sort_order, products!inner(name, collection_id)")
          .eq("products.collection_id", data.id)
          .order("sort_order"),
      ]);
      if ("error" in collections) {
        return fail(collections.error, "Não foi possível carregar a coleção.");
      }
      if (products.error) return fail(products.error, "Não foi possível carregar os produtos.");
      if (erpCover.error) return fail(erpCover.error, "Não foi possível carregar a capa.");
      if (images.error) return fail(images.error, "Não foi possível carregar as imagens.");

      const collection = collections.collections.find((item) => item.id === data.id);
      if (!collection) return invalid("Coleção não encontrada na vitrine.");

      const choices: { versionId: string; source: string }[] = [];
      if (erpCover.data?.version_id) {
        choices.push({ versionId: erpCover.data.version_id, source: "Capa no ERP" });
      }
      for (const row of images.data ?? []) {
        const product = (Array.isArray(row.products) ? row.products[0] : row.products) as
          { name: string } | undefined;
        if (!choices.some((choice) => choice.versionId === row.version_id)) {
          choices.push({ versionId: row.version_id, source: product?.name ?? "Produto" });
        }
      }

      const productRows = await toProductRows(caller, products.data);
      const pictures = await versionPictures(caller, [
        collection.coverVersionId,
        ...choices.map((choice) => choice.versionId),
      ]);
      const empty = { thumbUrl: null, displayUrl: null, width: null, height: null };
      return {
        ok: true,
        collection: {
          ...collection,
          coverUrl: collection.coverVersionId
            ? (pictures[collection.coverVersionId]?.thumbUrl ?? null)
            : null,
        },
        products: productRows.rows,
        covers: choices.map((choice) => ({
          ...choice,
          ...(pictures[choice.versionId] ?? empty),
        })),
      };
    },
  );

export const getShowcaseProduct = createServerFn({ method: "GET" })
  .validator(showcaseItemSchema)
  .handler(async ({ data }): Promise<Result<{ product: ShowcaseProduct }>> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const { data: product, error } = await caller.supabase.rpc("site_showcase_product", {
      p_product: data.id,
    });
    if (error) return fail(error, "Não foi possível carregar o produto.");
    return { ok: true, product: product as ShowcaseProduct };
  });

export const setListingPublished = createServerFn({ method: "POST" })
  .validator(setListingPublishedSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("site_set_listing_published", {
      p_kind: data.kind,
      p_id: data.id,
      p_published: data.published,
    });
    if (error) return fail(error, "Não foi possível alterar a vitrine.");
    return { ok: true };
  });

/**
 * Marks or unmarks several items at once. Each one goes through the same rule as a single switch
 * (only active items can be marked); the ones that cannot are skipped and counted.
 */
export const setListingsPublished = createServerFn({ method: "POST" })
  .validator(setListingsPublishedSchema)
  .handler(async ({ data }): Promise<Result<{ changed: number; skipped: number }>> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    let changed = 0;
    let skipped = 0;
    for (const itemId of data.ids) {
      const { error } = await caller.supabase.rpc("site_set_listing_published", {
        p_kind: data.kind,
        p_id: itemId,
        p_published: data.published,
      });
      if (!error) changed += 1;
      else if (error.message.includes("listing_not_eligible")) skipped += 1;
      else return fail(error, "Não foi possível alterar a vitrine.");
    }
    return { ok: true, changed, skipped };
  });

export const saveCollectionListing = createServerFn({ method: "POST" })
  .validator(saveCollectionListingSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const { data: version, error } = await caller.supabase.rpc("site_save_collection_listing", {
      p_collection: data.collectionId,
      p_published: data.published,
      p_featured: data.featured,
      p_accent: data.accent,
      p_description: data.description,
      p_cover: data.coverVersionId,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar a coleção na vitrine.");
    return { ok: true, version: Number(version) };
  });

export const saveProductListing = createServerFn({ method: "POST" })
  .validator(saveProductListingSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const { data: version, error } = await caller.supabase.rpc("site_save_product_listing", {
      p_product: data.productId,
      p_published: data.published,
      p_featured: data.featured,
      p_title: data.title,
      p_text: data.text,
      p_alt: data.alt,
      p_image: data.imageVersionId,
      p_show_price: data.showPrice,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o produto na vitrine.");
    return { ok: true, version: Number(version) };
  });

export const reorderListings = createServerFn({ method: "POST" })
  .validator(reorderListingsSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.catalog");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("site_reorder_listings", {
      p_kind: data.kind,
      p_ids: data.ids,
    });
    if (error) return fail(error, "Não foi possível salvar a nova ordem.");
    return { ok: true };
  });

/** A product of the showcase that can be picked for a section (on the site, with its picture). */
export type ProductChoice = {
  id: string;
  title: string;
  artCode: string;
  collectionName: string | null;
  imageUrl: string | null;
};

/**
 * The products that are on the site, for the field that picks the featured ones. Anyone who can
 * see the Site can load the list; it is small by nature (the showcase), so it comes in one go.
 */
export const listProductChoices = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ products: ProductChoice[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase.rpc("site_showcase_products", {
      p_search: null,
      p_collection: null,
      p_no_collection: false,
      p_category: null,
      p_offer: null,
      p_state: "on_site",
      p_limit: 200,
      p_offset: 0,
    });
    if (error) return fail(error, "Não foi possível carregar os produtos.");
    const { rows } = await toProductRows(caller, data);
    return {
      ok: true,
      products: rows.map((row) => ({
        id: row.id,
        title: row.title.pt || row.name,
        artCode: row.artCode,
        collectionName: row.collectionName,
        imageUrl: row.imageUrl ?? null,
      })),
    };
  },
);
