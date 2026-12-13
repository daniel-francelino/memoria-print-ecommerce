import { z } from "zod";
import { bagPath, collectionIndexPath, collectionPath, productPath } from "./store-paths";
import { SUPPORTED_LANGUAGES, type Language, type Translatable } from "./types";

export type Link =
  | { kind: "page"; pageId: string; newTab?: boolean | undefined }
  | { kind: "anchor"; pageId: string; blockId: string; newTab?: boolean | undefined }
  | { kind: "collection"; collectionId: string; newTab?: boolean | undefined }
  | { kind: "product"; productId: string; newTab?: boolean | undefined }
  | { kind: "bag"; newTab?: boolean | undefined }
  | { kind: "url"; url: string; newTab?: boolean | undefined }
  | { kind: "whatsapp"; message: Translatable }
  | { kind: "email"; subject?: Translatable | undefined };

export type LinkKind = Link["kind"];

export const LINK_KINDS: { kind: LinkKind; label: string; hint: string }[] = [
  { kind: "page", label: "Página do site", hint: "Leva a uma das páginas do site." },
  { kind: "anchor", label: "Secção de uma página", hint: "Leva a um bloco de uma página." },
  { kind: "collection", label: "Coleção", hint: "Leva a uma coleção do catálogo." },
  { kind: "product", label: "Print", hint: "Leva à página de um print." },
  { kind: "bag", label: "Sacola", hint: "Leva à sacola de compras." },
  {
    kind: "url",
    label: "Endereço",
    hint: "Um endereço completo (https://…) ou um caminho do site (/…).",
  },
  { kind: "whatsapp", label: "WhatsApp", hint: "Abre uma conversa com a mensagem já escrita." },
  { kind: "email", label: "Email", hint: "Abre o programa de email." },
];

const pageRef = z.string().uuid("Escolha a página.");
const blockRef = z.string().uuid("Escolha a secção.");
const productRef = z.string().uuid("Escolha o print.");
const collectionRef = z.string().uuid("Escolha a coleção.");
const text = (max: number) =>
  z.object({
    pt: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    en: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    es: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
  });

const urlSchema = z
  .string()
  .trim()
  .min(1, "Escreva o endereço.")
  .max(500, "Use no máximo 500 caracteres.")
  .refine(
    (value) =>
      /^https:\/\/[^\s]+$/.test(value) || /^\/[A-Za-z0-9._~%!$&'()*+,;=:@/#?-]*$/.test(value),
    "Use um endereço completo (https://…) ou um caminho do site, como /catalog.",
  );

export const linkSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("page"), pageId: pageRef, newTab: z.boolean().optional() }),
  z.object({
    kind: z.literal("anchor"),
    pageId: pageRef,
    blockId: blockRef,
    newTab: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("collection"),
    collectionId: collectionRef,
    newTab: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("product"), productId: productRef, newTab: z.boolean().optional() }),
  z.object({ kind: z.literal("bag"), newTab: z.boolean().optional() }),
  z.object({ kind: z.literal("url"), url: urlSchema, newTab: z.boolean().optional() }),
  z.object({
    kind: z.literal("whatsapp"),
    message: text(300).refine((value) => value.pt.length > 0, {
      message: "Escreva a mensagem em português.",
      path: ["pt"],
    }),
  }),
  z.object({ kind: z.literal("email"), subject: text(120).optional() }),
]);

export const optionalLinkSchema = linkSchema.nullable();

export const isLink = (value: unknown): value is Link => linkSchema.safeParse(value).success;

export function emptyLink(kind: LinkKind): Link {
  switch (kind) {
    case "page":
      return { kind, pageId: "" };
    case "anchor":
      return { kind, pageId: "", blockId: "" };
    case "collection":
      return { kind, collectionId: "" };
    case "product":
      return { kind, productId: "" };
    case "bag":
      return { kind };
    case "url":
      return { kind, url: "" };
    case "whatsapp":
      return { kind, message: { pt: "", en: "", es: "" } };
    case "email":
      return { kind };
  }
}

export type ProductSlugs = Partial<Record<Language, string>>;

export type LinkContext = {
  pages: Record<string, { paths: Record<Language, string>; anchors: Record<string, string> }>;
  collections: Record<string, { slug: string }>;
  productSlugs: Record<string, ProductSlugs>;
  catalogPageId: string | null;
  homePageId: string | null;
  whatsapp: string;
  email: string;
  languageInUrl: boolean;
  defaultLanguage: Language;
};

export const productRefFor = (
  productSlugs: Record<string, ProductSlugs>,
  productId: string,
  lang: Language,
): string => {
  const slugs = productSlugs[productId];
  return slugs?.[lang] || slugs?.pt || productId;
};

export type ResolvedLink = { href: string; newTab: boolean };

const withLanguage = (path: string, lang: Language, ctx: LinkContext) => {
  if (!ctx.languageInUrl) return path;
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
};

const pick = (text: Translatable | undefined, lang: Language) =>
  text?.[lang]?.trim() || text?.pt?.trim() || "";

export function resolveLink(
  link: Link | null | undefined,
  ctx: LinkContext,
  lang: Language,
): ResolvedLink | null {
  if (!link) return null;
  switch (link.kind) {
    case "page": {
      const page = ctx.pages[link.pageId];
      if (!page) return null;
      if (link.pageId === ctx.catalogPageId) {
        return { href: collectionIndexPath(lang), newTab: Boolean(link.newTab) };
      }
      return {
        href: withLanguage(page.paths[lang] || page.paths.pt, lang, ctx),
        newTab: Boolean(link.newTab),
      };
    }
    case "anchor": {
      const page = ctx.pages[link.pageId];
      const anchor = page?.anchors[link.blockId];
      if (!page) return null;
      const path = withLanguage(page.paths[lang] || page.paths.pt, lang, ctx);
      return { href: anchor ? `${path}#${anchor}` : path, newTab: Boolean(link.newTab) };
    }
    case "collection": {
      const collection = ctx.collections[link.collectionId];
      if (!collection) return null;
      return {
        href: collectionPath(lang, encodeURIComponent(collection.slug)),
        newTab: Boolean(link.newTab),
      };
    }
    case "product":
      return link.productId
        ? {
            href: productPath(lang, productRefFor(ctx.productSlugs, link.productId, lang)),
            newTab: Boolean(link.newTab),
          }
        : null;
    case "bag":
      return { href: bagPath(lang), newTab: Boolean(link.newTab) };
    case "url":
      return link.url
        ? { href: link.url, newTab: Boolean(link.newTab) || link.url.startsWith("https://") }
        : null;
    case "whatsapp": {
      const message = pick(link.message, lang);
      if (!ctx.whatsapp) return null;
      return {
        href: `https://wa.me/${ctx.whatsapp}${message ? `?text=${encodeURIComponent(message)}` : ""}`,
        newTab: true,
      };
    }
    case "email": {
      if (!ctx.email) return null;
      const subject = pick(link.subject, lang);
      return {
        href: `mailto:${ctx.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`,
        newTab: false,
      };
    }
  }
}

export const fillMessage = (message: string, values: { print?: string; collection?: string }) =>
  message
    .replaceAll("{{print}}", values.print ?? "")
    .replaceAll("{{collection}}", values.collection ?? "");

export const missingLanguages = (text: Translatable | undefined, active: Language[]) =>
  active.filter((lang) => !text?.[lang]?.trim());

export const allLanguages = SUPPORTED_LANGUAGES;

export type ResolvedLinks = Record<string, ResolvedLink | null | undefined>;

export const buttonLink = (links: ResolvedLinks, key: string): ResolvedLink | null =>
  links[key] ?? null;
