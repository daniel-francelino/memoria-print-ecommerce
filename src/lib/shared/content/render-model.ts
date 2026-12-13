import type { LinkContext, Link, ProductSlugs } from "./link";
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
import type { LayoutRegion } from "@/lib/shared/content/types";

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
  region: LayoutRegion;
  component: string;
  content: JsonObject;
};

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

export type RenderShowcase = { collections: RenderCollection[] };

export type RenderSite = {
  links: LinkContext;
  menus: Record<string, RenderMenuItem[]>;
  layouts: Record<string, RenderLayout>;
  defaults: { header: string | null; footer: string | null };
  contacts: SiteSettingsMap["contacts"];
  social: SiteSettingsMap["social"];
  languages: SiteSettingsMap["languages"];
  messages: MessageTemplates;
  pictures: Record<string, string | null>;
  fairs: PublishedFair[];
  collections: Record<string, { name: string; slug: string }>;
  showcase: RenderShowcase;
};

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

export const layoutFor = (
  site: RenderSite,
  page: Pick<RenderPage, "headerId" | "footerId">,
  region: LayoutRegion,
): RenderLayout | null => {
  const chosen = region === "header" ? page.headerId : page.footerId;
  const id = (chosen && site.layouts[chosen] ? chosen : null) ?? site.defaults[region];
  return id ? (site.layouts[id] ?? null) : null;
};

export function buildLinkContext(input: {
  pages: {
    id: string;
    systemKey: SystemKey | null;
    paths: Record<Language, string>;
    anchors: Record<string, string>;
  }[];
  collections: Record<string, { slug: string }>;
  productSlugs?: Record<string, ProductSlugs>;
  contacts: SiteSettingsMap["contacts"];
  languages: SiteSettingsMap["languages"];
}): LinkContext {
  return {
    pages: Object.fromEntries(
      input.pages.map((page) => [page.id, { paths: page.paths, anchors: page.anchors }]),
    ),
    collections: input.collections,
    productSlugs: input.productSlugs ?? {},
    catalogPageId: input.pages.find((page) => page.systemKey === "catalog")?.id ?? null,
    homePageId: input.pages.find((page) => page.systemKey === "home")?.id ?? null,
    whatsapp: input.contacts.whatsapp,
    email: input.contacts.email,
    languageInUrl: input.languages.inUrl,
    defaultLanguage: input.languages.fallback,
  };
}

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
