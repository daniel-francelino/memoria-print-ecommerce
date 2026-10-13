import { z } from "zod";

import { SUPPORTED_LANGUAGES, type Language, type Translatable } from "./types";

/**
 * A destination, the same everywhere it is needed (menus, buttons, cards, the footer, links inside
 * text). It refers to things by id, so renaming a page or changing its address never breaks a link;
 * the address is worked out when the page is shown (`resolveLink`).
 */
export type Link =
  | { kind: "page"; pageId: string; newTab?: boolean | undefined }
  | { kind: "anchor"; pageId: string; blockId: string; newTab?: boolean | undefined }
  | { kind: "collection"; collectionId: string; newTab?: boolean | undefined }
  | { kind: "url"; url: string; newTab?: boolean | undefined }
  | { kind: "whatsapp"; message: Translatable }
  | { kind: "email"; subject?: Translatable | undefined };

export type LinkKind = Link["kind"];

export const LINK_KINDS: { kind: LinkKind; label: string; hint: string }[] = [
  { kind: "page", label: "Página do site", hint: "Leva a uma das páginas do site." },
  { kind: "anchor", label: "Secção de uma página", hint: "Leva a um bloco de uma página." },
  { kind: "collection", label: "Coleção", hint: "Leva a uma coleção do catálogo." },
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
const collectionRef = z.string().uuid("Escolha a coleção.");
const text = (max: number) =>
  z.object({
    pt: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    en: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    es: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
  });

/** https://… or a path of the site (/…, /sobre#equipa); never `javascript:` and the like. */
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

/** A button that is optional: the link may be left out (no link at all). */
export const optionalLinkSchema = linkSchema.nullable();

export const isLink = (value: unknown): value is Link => linkSchema.safeParse(value).success;

/** A new link of this kind, with nothing chosen yet (it fails validation until it is filled in). */
export function emptyLink(kind: LinkKind): Link {
  switch (kind) {
    case "page":
      return { kind, pageId: "" };
    case "anchor":
      return { kind, pageId: "", blockId: "" };
    case "collection":
      return { kind, collectionId: "" };
    case "url":
      return { kind, url: "" };
    case "whatsapp":
      return { kind, message: { pt: "", en: "", es: "" } };
    case "email":
      return { kind };
  }
}

// Resolving -----------------------------------------------------------------------------------------------

/** What the site knows when a link is turned into an address. */
export type LinkContext = {
  /** Pages by id: their address per language, and the anchor of each of their blocks. */
  pages: Record<string, { paths: Record<Language, string>; anchors: Record<string, string> }>;
  /** Collections by id (their slug is the anchor in the catalogue page). */
  collections: Record<string, { slug: string }>;
  /** The page that shows the catalogue (to anchor a collection to). */
  catalogPageId: string | null;
  /** The home page (where the logo leads). */
  homePageId: string | null;
  whatsapp: string;
  email: string;
  /** The language goes in the address (`/en/…`). */
  languageInUrl: boolean;
  /** The language of the visitor when the language goes in the address. */
  defaultLanguage: Language;
};

export type ResolvedLink = { href: string; newTab: boolean };

const withLanguage = (path: string, lang: Language, ctx: LinkContext) => {
  if (!ctx.languageInUrl || lang === ctx.defaultLanguage) return path;
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
};

const pick = (text: Translatable | undefined, lang: Language) =>
  text?.[lang]?.trim() || text?.pt?.trim() || "";

/**
 * The address a link leads to, in one language; null when it points to something that is not there
 * (a page that was deleted…), so the caller can hide the button instead of showing a dead one.
 */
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
      const catalog = ctx.catalogPageId ? ctx.pages[ctx.catalogPageId] : null;
      if (!collection || !catalog) return null;
      const path = withLanguage(catalog.paths[lang] || catalog.paths.pt, lang, ctx);
      return { href: `${path}#${collection.slug}`, newTab: Boolean(link.newTab) };
    }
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

/** `{{print}}` and `{{collection}}` in a WhatsApp message, filled in for a print or collection. */
export const fillMessage = (message: string, values: { print?: string; collection?: string }) =>
  message
    .replaceAll("{{print}}", values.print ?? "")
    .replaceAll("{{collection}}", values.collection ?? "");

/** Whether every language the site offers has the text (for the publish checks). */
export const missingLanguages = (text: Translatable | undefined, active: Language[]) =>
  active.filter((lang) => !text?.[lang]?.trim());

export const allLanguages = SUPPORTED_LANGUAGES;

/** Links already resolved to an address, by the name the component gives them (see `resolveLink`). */
export type ResolvedLinks = Record<string, ResolvedLink | null | undefined>;

/**
 * The address for a button of a section: the resolved link when the section was given links
 * (a missing one hides the button), or the section's own default when it was not (the static site).
 */
export const buttonLink = (
  links: ResolvedLinks | undefined,
  key: string,
  fallback: ResolvedLink,
): ResolvedLink | null => (links ? (links[key] ?? null) : fallback);
