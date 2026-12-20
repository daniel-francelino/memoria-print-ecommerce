import { serializeDescription } from "@/lib/shared/content/product-description";
import {
  descriptionOf,
  descriptionPlainText,
  translatedLanguagesOf,
} from "@/lib/site/shop/product-description";
import { DEFAULT_LANGUAGE_CODE } from "@/lib/shared/language";
import {
  SUPPORTED_LANGUAGES,
  type Language,
  type PublishedSite,
  type Translatable,
} from "@/lib/shared/content/types";
import type { Cart } from "@/lib/site/shop/cart-types";
import { contentBlocksFor } from "@/lib/site/shop/block-join";
import { CatalogStatus } from "@/lib/site/shop/catalog-types";
import type {
  CatalogItem,
  CatalogPage,
  ListingRequest,
  ProductShowcase,
  ProductSlugs,
  ShopImage,
  ShopListing,
  ShopProduct,
  SitemapProductSlugs,
} from "@/lib/site/shop/catalog-types";

export type ShowcaseSite = Pick<PublishedSite, "media" | "showcase">;
type PublishedProduct = PublishedSite["showcase"]["products"][number];

const localizedName = (product: PublishedProduct | undefined, language: Language): string | null =>
  language === DEFAULT_LANGUAGE_CODE ? null : product?.title[language].trim() || null;

const firstFilled = (...values: (string | null | undefined)[]): string =>
  values.map((value) => value?.trim() ?? "").find((value) => value.length > 0) ?? "";

export const displayTitleOf = (
  product: PublishedProduct,
  erpName: string | null | undefined,
): Translatable => {
  const base = firstFilled(product.title.pt, erpName, product.artCode);
  return Object.fromEntries(
    SUPPORTED_LANGUAGES.map((language) => [
      language,
      language === DEFAULT_LANGUAGE_CODE
        ? base
        : firstFilled(product.title[language], erpName, base),
    ]),
  ) as Translatable;
};

const publishedProductsById = (site: ShowcaseSite): Map<string, PublishedProduct> =>
  new Map(site.showcase.products.map((product) => [product.id, product]));

export const imageOf = (site: ShowcaseSite, product: PublishedProduct): ShopImage | null => {
  if (!product.image) return null;
  const media = site.media[product.image.versionId];
  if (!media) return null;
  return {
    url: media.large,
    thumbUrl: media.small,
    width: media.width,
    height: media.height,
    alt: product.alt,
  };
};

export const withCatalogImages = (page: CatalogPage, site: ShowcaseSite | null): CatalogPage => {
  if (!site) return page;
  const products = publishedProductsById(site);
  const items: CatalogItem[] = page.items.map((item) => {
    const product = products.get(item.id);
    return { ...item, image: product ? imageOf(site, product) : null };
  });
  return { ...page, items };
};

const showcaseOf = (
  site: ShowcaseSite,
  status: CatalogStatus,
  productId: string,
): ProductShowcase | null => {
  if (status !== CatalogStatus.ItemUnavailable) return null;
  const product = publishedProductsById(site).get(productId);
  if (!product) return null;
  const collection = site.showcase.collections.find((item) => item.id === product.collectionId);
  return {
    id: product.id,
    title: displayTitleOf(product, null),
    text: product.text,
    description: serializeDescription(descriptionOf(product.description)),
    image: imageOf(site, product),
    collection: collection ? { slug: collection.slug, name: collection.name } : null,
  };
};

export const withProductImages = (
  detail: ShopProduct,
  site: ShowcaseSite | null,
  productId: string,
  language: Language = DEFAULT_LANGUAGE_CODE,
): ShopProduct => {
  if (!site) return detail;
  if (!detail.product) return { ...detail, showcase: showcaseOf(site, detail.status, productId) };
  const published = publishedProductsById(site).get(detail.product.id);
  const image = published ? imageOf(site, published) : null;
  const richDescription = descriptionOf(published?.description);
  const contentBlocks = contentBlocksFor(site, published?.categoryId);
  return {
    ...detail,
    product: {
      ...detail.product,
      name: localizedName(published, language) ?? detail.product.name,
      translatedLanguages: published
        ? translatedLanguagesOf(published.title, published.description)
        : [],
      description: descriptionPlainText(richDescription, language),
      richDescription: serializeDescription(richDescription),
      images: image ? [image] : [],
      ...(contentBlocks ? { contentBlocks } : {}),
    },
  };
};

export const sitemapProductsOf = (
  grouped: ReadonlyMap<string, ProductSlugs>,
  sellable: ReadonlyMap<string, boolean>,
  site: ShowcaseSite,
): Record<string, SitemapProductSlugs> => {
  const published = publishedProductsById(site);
  const products: Record<string, SitemapProductSlugs> = {};
  for (const [id, slugs] of grouped) {
    if (!slugs.pt) continue;
    const flag = sellable.get(id);
    const item = published.get(id);
    const translated = item ? translatedLanguagesOf(item.title, item.description) : [];
    products[id] =
      flag === undefined
        ? { ...slugs, pt: slugs.pt, translated }
        : { ...slugs, pt: slugs.pt, sellable: flag, translated };
  }
  return products;
};

const byEditorialOrder = (left: PublishedProduct, right: PublishedProduct) =>
  left.sortOrder - right.sortOrder || left.artCode.localeCompare(right.artCode);

export const buildListing = (
  site: ShowcaseSite,
  request: ListingRequest,
  catalog: { currency: string; items: CatalogItem[] } | null,
): ShopListing => {
  const offered = new Map((catalog?.items ?? []).map((item) => [item.id, item]));
  const wanted = request.productIds ? new Set(request.productIds) : null;
  const items = site.showcase.products
    .filter(
      (product) =>
        (!request.collectionId || product.collectionId === request.collectionId) &&
        (!request.featuredOnly || product.featured) &&
        (!wanted || wanted.has(product.id)),
    )
    .sort(byEditorialOrder)
    .map((product) => {
      const offer = offered.get(product.id);
      return {
        productId: product.id,
        collectionId: product.collectionId,
        title: displayTitleOf(product, offer?.name),
        text: product.text,
        featured: product.featured,
        sortOrder: product.sortOrder,
        showcasePriceCents: product.price?.fromCents ?? null,
        image: imageOf(site, product),
        buyable: offer
          ? {
              fromPriceCents: offer.fromPriceCents,
              previousPriceCents: offer.previousPriceCents,
              variantCount: offer.variantCount,
            }
          : null,
      };
    });
  const collections = [...site.showcase.collections]
    .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name))
    .map((collection) => {
      const media = collection.cover ? site.media[collection.cover.versionId] : undefined;
      return {
        id: collection.id,
        slug: collection.slug,
        name: collection.name,
        description: collection.description,
        featured: collection.featured,
        sortOrder: collection.sortOrder,
        cover: media ? { url: media.large, width: media.width, height: media.height } : null,
      };
    });
  return { currency: catalog?.currency ?? null, collections, items };
};

export const withCartImages = (cart: Cart, site: ShowcaseSite | null): Cart => {
  if (!site) return cart;
  const products = publishedProductsById(site);
  return {
    ...cart,
    items: cart.items.map((item) => {
      const product = products.get(item.productId);
      return { ...item, image: product ? imageOf(site, product) : null };
    }),
  };
};
