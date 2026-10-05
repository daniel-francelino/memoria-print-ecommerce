import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/auth/server-guards";
import { denied, fail, type Result } from "@/lib/server-utils";

import {
  collectionIdSchema,
  collectionIdsSchema,
  productIdSchema,
  productIdsSchema,
  saveCoverSchema,
  saveGallerySchema,
  saveVariantImageSchema,
  variantIdSchema,
  variantIdsSchema,
} from "./schemas";
import { signUrls } from "./signing";
import type { GalleryImage, SingleImage } from "./types";

type RawVersion = {
  id: string;
  asset_id: string;
  thumb_key: string | null;
  display_key: string | null;
  storage_key: string;
  width: number;
  height: number;
  media_assets: { title: string } | { title: string }[] | null;
};

const VERSION =
  "media_versions(id, asset_id, thumb_key, display_key, storage_key, width, height, media_assets(title))";

const one = <T>(value: T | T[] | null | undefined): T | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;

const keysOf = (version: RawVersion) => [
  version.thumb_key,
  version.display_key,
  version.storage_key,
];

const thumb = (version: RawVersion, urls: Map<string, string>) =>
  urls.get(version.thumb_key ?? "") ??
  urls.get(version.display_key ?? "") ??
  urls.get(version.storage_key) ??
  null;

const display = (version: RawVersion, urls: Map<string, string>) =>
  urls.get(version.display_key ?? "") ?? urls.get(version.storage_key) ?? null;

// Product gallery ----------------------------------------------------------------------------

export const getProductGallery = createServerFn({ method: "GET" })
  .validator(productIdSchema)
  .handler(async ({ data }): Promise<Result<{ images: GalleryImage[] }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_images")
      .select(`role, sort_order, alt_text, caption, ${VERSION}`)
      .eq("product_id", data.productId)
      .order("sort_order");
    if (error) return fail(error, "Não foi possível carregar as imagens.");

    const versions = rows.map((row) =>
      one(row.media_versions as unknown as RawVersion | RawVersion[]),
    );
    const urls = await signUrls(
      caller,
      versions.flatMap((version) => (version ? keysOf(version) : [])),
    );

    return {
      ok: true,
      images: rows.flatMap((row, index): GalleryImage[] => {
        const version = versions[index];
        if (!version) return [];
        return [
          {
            versionId: version.id,
            assetId: version.asset_id,
            title: one(version.media_assets)?.title ?? "",
            role: row.role as "primary" | "gallery",
            alt: (row.alt_text as string | null) ?? "",
            caption: (row.caption as string | null) ?? "",
            width: version.width,
            height: version.height,
            thumbUrl: thumb(version, urls),
            displayUrl: display(version, urls),
          },
        ];
      }),
    };
  });

/** Replaces the gallery (order, main image, alt text) in one transaction. Needs `products.update`. */
export const saveProductGallery = createServerFn({ method: "POST" })
  .validator(saveGallerySchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("products.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_product_images", {
      p_product: data.productId,
      p_items: data.items.map((item) => ({
        versionId: item.versionId,
        role: item.role,
        alt: item.alt,
        caption: item.caption,
      })),
    });
    if (error) return fail(error, "Não foi possível guardar as imagens.");
    return { ok: true };
  });

/** Main image of each product, for lists. Products without one are left out. */
export const getProductThumbs = createServerFn({ method: "GET" })
  .validator(productIdsSchema)
  .handler(async ({ data }): Promise<Result<{ thumbs: Record<string, string> }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;
    if (data.productIds.length === 0) return { ok: true, thumbs: {} };

    const { data: rows, error } = await caller.supabase
      .from("product_images")
      .select(`product_id, ${VERSION}`)
      .eq("role", "primary")
      .in("product_id", data.productIds);
    if (error) return fail(error);

    const versions = rows.map((row) =>
      one(row.media_versions as unknown as RawVersion | RawVersion[]),
    );
    const urls = await signUrls(
      caller,
      versions.flatMap((version) => (version ? [version.thumb_key, version.storage_key] : [])),
    );

    const thumbs: Record<string, string> = {};
    rows.forEach((row, index) => {
      const version = versions[index];
      const url = version ? thumb(version, urls) : null;
      if (url) thumbs[row.product_id as string] = url;
    });
    return { ok: true, thumbs };
  });

// Collection cover ---------------------------------------------------------------------------

export const getCollectionCover = createServerFn({ method: "GET" })
  .validator(collectionIdSchema)
  .handler(async ({ data }): Promise<Result<{ cover: SingleImage | null }>> => {
    const caller = await requireActionServer(["collections.view", "products.view"]);
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("collection_covers")
      .select(`alt_text, ${VERSION}`)
      .eq("collection_id", data.collectionId)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível carregar a capa.");

    const version = row ? one(row.media_versions as unknown as RawVersion | RawVersion[]) : null;
    if (!row || !version) return { ok: true, cover: null };

    const urls = await signUrls(caller, keysOf(version));
    return {
      ok: true,
      cover: {
        versionId: version.id,
        assetId: version.asset_id,
        title: one(version.media_assets)?.title ?? "",
        alt: (row.alt_text as string | null) ?? "",
        thumbUrl: thumb(version, urls),
        displayUrl: display(version, urls),
      },
    };
  });

/** Sets or removes the cover (`versionId: null`). Needs `collections.update`. */
export const saveCollectionCover = createServerFn({ method: "POST" })
  .validator(saveCoverSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("collections.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_collection_cover", {
      p_collection: data.collectionId,
      p_version: data.versionId,
      p_alt: data.alt,
    });
    if (error) return fail(error, "Não foi possível guardar a capa.");
    return { ok: true };
  });

export const getCollectionThumbs = createServerFn({ method: "GET" })
  .validator(collectionIdsSchema)
  .handler(async ({ data }): Promise<Result<{ thumbs: Record<string, string> }>> => {
    const caller = await requireActionServer(["collections.view", "products.view"]);
    if (!caller) return denied;
    if (data.collectionIds.length === 0) return { ok: true, thumbs: {} };

    const { data: rows, error } = await caller.supabase
      .from("collection_covers")
      .select(`collection_id, ${VERSION}`)
      .in("collection_id", data.collectionIds);
    if (error) return fail(error);

    const versions = rows.map((row) =>
      one(row.media_versions as unknown as RawVersion | RawVersion[]),
    );
    const urls = await signUrls(
      caller,
      versions.flatMap((version) => (version ? [version.thumb_key, version.storage_key] : [])),
    );

    const thumbs: Record<string, string> = {};
    rows.forEach((row, index) => {
      const version = versions[index];
      const url = version ? thumb(version, urls) : null;
      if (url) thumbs[row.collection_id as string] = url;
    });
    return { ok: true, thumbs };
  });

// Variation image ----------------------------------------------------------------------------

/** The image of a variation, plus the product's main image to show when there is none. */
export const getVariantImage = createServerFn({ method: "GET" })
  .validator(variantIdSchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ image: SingleImage | null; fallback: SingleImage | null }>> => {
      const caller = await requireActionServer("variants.view");
      if (!caller) return denied;

      const { data: own, error } = await caller.supabase
        .from("variant_images")
        .select(`alt_text, ${VERSION}`)
        .eq("variant_id", data.variantId)
        .maybeSingle();
      if (error) return fail(error, "Não foi possível carregar a imagem.");

      const { data: variant } = await caller.supabase
        .from("product_variants")
        .select("product_id")
        .eq("id", data.variantId)
        .maybeSingle();
      const { data: main } = variant
        ? await caller.supabase
            .from("product_images")
            .select(`alt_text, ${VERSION}`)
            .eq("product_id", variant.product_id as string)
            .eq("role", "primary")
            .maybeSingle()
        : { data: null };

      const ownVersion = own
        ? one(own.media_versions as unknown as RawVersion | RawVersion[])
        : null;
      const mainVersion = main
        ? one(main.media_versions as unknown as RawVersion | RawVersion[])
        : null;
      const urls = await signUrls(caller, [
        ...(ownVersion ? keysOf(ownVersion) : []),
        ...(mainVersion ? keysOf(mainVersion) : []),
      ]);

      const build = (
        version: RawVersion | null,
        row: { alt_text: unknown } | null,
      ): SingleImage | null =>
        version && row
          ? {
              versionId: version.id,
              assetId: version.asset_id,
              title: one(version.media_assets)?.title ?? "",
              alt: (row.alt_text as string | null) ?? "",
              thumbUrl: thumb(version, urls),
              displayUrl: display(version, urls),
            }
          : null;

      return { ok: true, image: build(ownVersion, own), fallback: build(mainVersion, main) };
    },
  );

export const saveVariantImage = createServerFn({ method: "POST" })
  .validator(saveVariantImageSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("variants.update");
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("set_variant_image", {
      p_variant: data.variantId,
      p_version: data.versionId,
      p_alt: data.alt,
    });
    if (error) return fail(error, "Não foi possível guardar a imagem.");
    return { ok: true };
  });

/** Thumbnail per variation: its own image, else the main image of its product. */
export const getVariantThumbs = createServerFn({ method: "GET" })
  .validator(variantIdsSchema)
  .handler(async ({ data }): Promise<Result<{ thumbs: Record<string, string> }>> => {
    const caller = await requireActionServer("variants.view");
    if (!caller) return denied;
    if (data.variantIds.length === 0) return { ok: true, thumbs: {} };

    const [own, variants] = await Promise.all([
      caller.supabase
        .from("variant_images")
        .select(`variant_id, ${VERSION}`)
        .in("variant_id", data.variantIds),
      caller.supabase.from("product_variants").select("id, product_id").in("id", data.variantIds),
    ]);
    if (own.error) return fail(own.error);

    const productIds = [...new Set((variants.data ?? []).map((row) => row.product_id as string))];
    const mains = productIds.length
      ? await caller.supabase
          .from("product_images")
          .select(`product_id, ${VERSION}`)
          .eq("role", "primary")
          .in("product_id", productIds)
      : { data: [] as Record<string, unknown>[] };

    const ownVersions = own.data.map((row) =>
      one(row.media_versions as unknown as RawVersion | RawVersion[]),
    );
    const mainRows = (mains.data ?? []) as Record<string, unknown>[];
    const mainVersions = mainRows.map((row) =>
      one(row["media_versions"] as RawVersion | RawVersion[]),
    );

    const urls = await signUrls(
      caller,
      [...ownVersions, ...mainVersions].flatMap((version) =>
        version ? [version.thumb_key, version.storage_key] : [],
      ),
    );

    const mainByProduct = new Map<string, string>();
    mainRows.forEach((row, index) => {
      const version = mainVersions[index];
      const url = version ? thumb(version, urls) : null;
      if (url) mainByProduct.set(row["product_id"] as string, url);
    });

    const thumbs: Record<string, string> = {};
    for (const variant of variants.data ?? []) {
      const fallback = mainByProduct.get(variant.product_id as string);
      if (fallback) thumbs[variant.id as string] = fallback;
    }
    own.data.forEach((row, index) => {
      const version = ownVersions[index];
      const url = version ? thumb(version, urls) : null;
      if (url) thumbs[row.variant_id as string] = url;
    });
    return { ok: true, thumbs };
  });
