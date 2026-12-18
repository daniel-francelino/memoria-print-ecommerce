import {
  emptyDoc,
  isDocEmpty,
  richDocSchema,
  type RichDoc,
  type RichNode,
  type RichTranslatable,
} from "@/lib/shared/content/richtext";
import {
  SUPPORTED_LANGUAGES,
  type JsonValue,
  type Language,
  type PublishedContentBlock,
  type PublishedSite,
  type Translatable,
} from "@/lib/shared/content/types";
import { descriptionDoc } from "@/lib/site/shop/product-description";
import type {
  ShopComparisonBlock,
  ShopContentBlocks,
  ShopImage,
  ShopRichBlock,
} from "@/lib/site/shop/catalog-types";

type BlockSite = Pick<PublishedSite, "media" | "showcase">;
type Docs = Record<Language, JsonValue>;

const FALLBACK_LANGUAGE: Language = "pt";
const DOC_MAX = 100_000;
const docSchema = richDocSchema(DOC_MAX);

const fallbackText = (value: Translatable): Translatable => {
  const base = value.pt ?? "";
  return {
    pt: base,
    en: value.en?.trim() ? value.en : base,
    es: value.es?.trim() ? value.es : base,
  };
};

const readDoc = (value: unknown): RichDoc => {
  const parsed = docSchema.safeParse(value);
  return parsed.success ? parsed.data : emptyDoc();
};

const withMedia = (site: BlockSite, nodes: RichNode[]): RichNode[] =>
  nodes.flatMap((node): RichNode[] => {
    const content = node.content ? withMedia(site, node.content) : undefined;
    if (node.type !== "image" && node.type !== "imageText") {
      return [content ? { ...node, content } : node];
    }
    const versionId = node.attrs?.["versionId"];
    const media = typeof versionId === "string" ? site.media[versionId] : undefined;
    if (!media) return node.type === "imageText" ? (content ?? []) : [];
    const resolved: RichNode = {
      ...node,
      attrs: { ...node.attrs, src: media.large, thumbSrc: media.small },
    };
    return [content ? { ...resolved, content } : resolved];
  });

const richDocs = (site: BlockSite, value: unknown): Docs | null => {
  const source = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const rich = Object.fromEntries(
    SUPPORTED_LANGUAGES.map((lang) => [lang, readDoc(source[lang])]),
  ) as RichTranslatable;
  if (isDocEmpty(rich[FALLBACK_LANGUAGE])) return null;
  const docs = Object.fromEntries(
    SUPPORTED_LANGUAGES.map((lang) => {
      const doc = descriptionDoc(rich, lang, true) ?? emptyDoc();
      const resolved: RichDoc = { ...doc, content: withMedia(site, doc.content) };
      return [lang, JSON.parse(JSON.stringify(resolved)) as JsonValue];
    }),
  ) as Docs;
  return docs;
};

const imageFor = (
  site: BlockSite,
  versionId: string | null | undefined,
  alt: Translatable,
): ShopImage | null => {
  const media = versionId ? site.media[versionId] : undefined;
  if (!media) return null;
  return {
    url: media.large,
    thumbUrl: media.small,
    width: media.width,
    height: media.height,
    alt: fallbackText(alt),
  };
};

const richBlock = (site: BlockSite, block: PublishedContentBlock): ShopRichBlock => ({
  title: block.title ? fallbackText(block.title) : null,
  body: richDocs(site, block.body),
  image: imageFor(site, block.image?.versionId, block.imageAlt),
});

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const comparisonBlock = (
  site: BlockSite,
  block: PublishedContentBlock,
): ShopComparisonBlock | null => {
  const body = block.body as Record<string, { subtitle?: unknown; columns?: unknown } | undefined>;
  const columnsOf = (lang: Language): Record<string, unknown>[] => {
    const columns = body[lang]?.columns;
    return Array.isArray(columns) ? (columns as Record<string, unknown>[]) : [];
  };
  const base = columnsOf(FALLBACK_LANGUAGE);
  if (base.length === 0) return null;
  const pick = (lang: Language, index: number, field: string): string => {
    const own = text(columnsOf(lang)[index]?.[field]);
    return own.trim() ? own : text(base[index]?.[field]);
  };
  const subtitle = fallbackText({
    pt: text(body["pt"]?.subtitle),
    en: text(body["en"]?.subtitle),
    es: text(body["es"]?.subtitle),
  });
  const columns = base.map((column, index) => {
    const heading = fallbackText({
      pt: pick("pt", index, "heading"),
      en: pick("en", index, "heading"),
      es: pick("es", index, "heading"),
    });
    const versionId = text(column["image_version_id"]) || null;
    return {
      heading,
      note: fallbackText({
        pt: pick("pt", index, "note"),
        en: pick("en", index, "note"),
        es: pick("es", index, "note"),
      }),
      image: imageFor(site, versionId, heading),
      bullets: richDocs(site, {
        pt: columnsOf("pt")[index]?.["bullets"],
        en: columnsOf("en")[index]?.["bullets"],
        es: columnsOf("es")[index]?.["bullets"],
      }),
    };
  });
  return {
    title: block.title ? fallbackText(block.title) : null,
    subtitle,
    columns,
  };
};

export const contentBlocksFor = (
  site: BlockSite,
  categoryId: string | null | undefined,
): ShopContentBlocks | null => {
  const links = categoryId ? site.showcase.categoryBlocks?.[categoryId] : undefined;
  if (!links) return null;
  const blocks = new Map((site.showcase.blocks ?? []).map((block) => [block.id, block]));
  const find = (id: string | null, kind: PublishedContentBlock["kind"]) => {
    const block = id ? blocks.get(id) : undefined;
    return block && block.kind === kind ? block : null;
  };
  const details = find(links.details, "details");
  const learnMore = find(links.learnMore, "learn_more");
  const comparison = find(links.comparison, "comparison");
  const sizeGuide = find(links.sizeGuide, "size_guide");
  const result: ShopContentBlocks = {
    details: details ? richBlock(site, details) : null,
    learnMore: learnMore ? richBlock(site, learnMore) : null,
    comparison: comparison ? comparisonBlock(site, comparison) : null,
    sizeGuide: sizeGuide ? richBlock(site, sizeGuide) : null,
  };
  return Object.values(result).some((value) => value !== null) ? result : null;
};
