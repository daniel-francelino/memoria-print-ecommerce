import type { LinkContext } from "./link";
import type { Link } from "./link";
import type {
  Accent,
  JsonValue,
  Language,
  MessageTemplates,
  PageSeo,
  PublishedFair,
  PublishedSite,
  SiteSettingsMap,
  SystemKey,
  Translatable,
} from "./types";

/**
 * What the renderer needs to draw a page, whether the data is the working copy (the preview in
 * the backoffice) or a published release (the public site): the same shape, so the same code draws
 * both (docs/cms-dynamic-architecture.md, section 4).
 */

/** A JSON object: what a block's content and appearance are, and what can cross the wire. */
export type JsonObject = { [key: string]: JsonValue };

export type RenderBlock = {
  id: string;
  component: string;
  content: JsonObject;
  appearance: JsonObject;
  anchor: string | null;
  visible: boolean;
};

export type RenderPage = {
  id: string;
  systemKey: SystemKey | null;
  title: Translatable;
  seo: Partial<PageSeo>;
  headerId: string | null;
  footerId: string | null;
  blocks: RenderBlock[];
};

export type RenderMenuItem = {
  id: string;
  parentId: string | null;
  label: Translatable;
  link: Link | null;
};

export type RenderLayout = {
  id: string;
  region: "header" | "footer";
  component: string;
  content: JsonObject;
};

/** A print of the showcase as the catalogue and the collections draw it. */
export type RenderPrint = {
  id: string;
  title: Translatable;
  text: Translatable;
  alt: Translatable;
  image: { versionId: string; width: number | null; height: number | null };
};

export type RenderCollection = {
  id: string;
  slug: string;
  name: string;
  accent: Accent | null;
  description: Translatable;
  cover: { versionId: string } | null;
  prints: RenderPrint[];
};

/** The collections on the site, in order, each with the prints on the site (the ERP is the source). */
export type RenderShowcase = { collections: RenderCollection[] };

export type RenderSite = {
  links: LinkContext;
  menus: Record<string, RenderMenuItem[]>;
  layouts: Record<string, RenderLayout>;
  /** The layout used by a page that chooses none. */
  defaults: { header: string | null; footer: string | null };
  contacts: SiteSettingsMap["contacts"];
  social: SiteSettingsMap["social"];
  languages: SiteSettingsMap["languages"];
  messages: MessageTemplates;
  /** Address of the image of each library version (signed in the backoffice, public on the site). */
  pictures: Record<string, string | null>;
  fairs: PublishedFair[];
  /** Collections of the showcase, by id (name and slug), for links and cards. */
  collections: Record<string, { name: string; slug: string }>;
  /** What the catalogue and the collections show; empty keeps the prints that are in the code. */
  showcase: RenderShowcase;
};

/**
 * The showcase of a snapshot (a release, or the working copy) as the renderer needs it: prints
 * grouped under their collection, in the order the snapshot gives, without the ones that have no
 * image and the ones whose collection is not on the site.
 */
export function renderShowcaseFrom(showcase: PublishedSite["showcase"]): RenderShowcase {
  return {
    collections: showcase.collections.map((collection) => ({
      id: collection.id,
      slug: collection.slug,
      name: collection.name,
      accent: collection.accent,
      description: collection.description,
      cover: collection.cover ? { versionId: collection.cover.versionId } : null,
      prints: showcase.products.flatMap((product) =>
        product.collectionId === collection.id && product.image
          ? [
              {
                id: product.id,
                title: product.title,
                text: product.text,
                alt: product.alt,
                image: {
                  versionId: product.image.versionId,
                  width: product.image.width,
                  height: product.image.height,
                },
              },
            ]
          : [],
      ),
    })),
  };
}

export type RenderModel = { site: RenderSite; page: RenderPage };

/** The layout a page uses for a region: the one it chose, or the site's default. */
export const layoutFor = (
  site: RenderSite,
  page: Pick<RenderPage, "headerId" | "footerId">,
  region: "header" | "footer",
): RenderLayout | null => {
  const chosen = region === "header" ? page.headerId : page.footerId;
  const id = (chosen && site.layouts[chosen] ? chosen : null) ?? site.defaults[region];
  return id ? (site.layouts[id] ?? null) : null;
};

/** The link context from the pages of a model (every page, so the editor sees where links go). */
export function buildLinkContext(input: {
  pages: {
    id: string;
    systemKey: SystemKey | null;
    paths: Record<Language, string>;
    anchors: Record<string, string>;
  }[];
  collections: Record<string, { slug: string }>;
  contacts: SiteSettingsMap["contacts"];
  languages: SiteSettingsMap["languages"];
}): LinkContext {
  return {
    pages: Object.fromEntries(
      input.pages.map((page) => [page.id, { paths: page.paths, anchors: page.anchors }]),
    ),
    collections: input.collections,
    catalogPageId: input.pages.find((page) => page.systemKey === "catalog")?.id ?? null,
    homePageId: input.pages.find((page) => page.systemKey === "home")?.id ?? null,
    whatsapp: input.contacts.whatsapp,
    email: input.contacts.email,
    languageInUrl: input.languages.inUrl,
    defaultLanguage: input.languages.fallback,
  };
}

/**
 * A page of a published release, ready to draw; null when the address is not one of its pages.
 * `path` is the address without the language prefix (`/`, `/sobre-nos`).
 */
export function renderModelFromPublished(
  published: PublishedSite,
  match: { path: string } | { pageId: string },
): RenderModel | null {
  const page =
    "pageId" in match
      ? published.pages.find((item) => item.id === match.pageId)
      : published.pages.find((item) =>
          (["pt", "en", "es"] as Language[]).some((lang) => item.paths[lang] === match.path),
        );
  if (!page) return null;

  const collections = Object.fromEntries(
    published.showcase.collections.map((collection) => [
      collection.id,
      { name: collection.name, slug: collection.slug },
    ]),
  );
  const links = buildLinkContext({
    pages: published.pages.map((item) => ({
      id: item.id,
      systemKey: item.systemKey,
      paths: item.paths,
      anchors: Object.fromEntries(
        item.blocks.flatMap((block) => (block.anchor ? [[block.id, block.anchor]] : [])),
      ),
    })),
    collections,
    contacts: published.settings.contacts,
    languages: published.settings.languages,
  });

  return {
    page: {
      id: page.id,
      systemKey: page.systemKey,
      title: page.title,
      seo: page.seo,
      headerId: page.headerId,
      footerId: page.footerId,
      blocks: page.blocks.map((block) => ({
        id: block.id,
        component: block.component,
        content: block.content,
        appearance: block.appearance,
        anchor: block.anchor,
        visible: true,
      })),
    },
    site: {
      links,
      menus: Object.fromEntries(
        published.menus.map((menu) => [
          menu.id,
          menu.items.map((item) => ({
            id: item.id,
            parentId: item.parentId,
            label: item.label,
            link: (item.link ?? null) as Link | null,
          })),
        ]),
      ),
      layouts: Object.fromEntries(
        published.layouts.map((layout) => [
          layout.id,
          {
            id: layout.id,
            region: layout.region,
            component: layout.component,
            content: layout.content,
          },
        ]),
      ),
      defaults: {
        header:
          published.layouts.find((layout) => layout.region === "header" && layout.isDefault)?.id ??
          null,
        footer:
          published.layouts.find((layout) => layout.region === "footer" && layout.isDefault)?.id ??
          null,
      },
      contacts: published.settings.contacts,
      social: published.settings.social,
      languages: published.settings.languages,
      messages: published.settings.message_templates,
      pictures: Object.fromEntries(
        Object.entries(published.media).map(([versionId, media]) => [versionId, media.large]),
      ),
      fairs: published.fairs,
      collections,
      showcase: renderShowcaseFrom(published.showcase),
    },
  };
}
