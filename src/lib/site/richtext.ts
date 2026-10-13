import { z } from "zod";

import { linkSchema, type Link } from "./link";
import { SUPPORTED_LANGUAGES, type Language } from "./types";

/**
 * Rich text, stored as the document of the editor (Tiptap/ProseMirror JSON), one per language.
 * It is checked against an allow-list of nodes, marks and attributes, so what reaches the site is
 * never HTML: the site draws it itself, with the brand's styles (see `RichTextView`).
 *
 * Brand rules: no free colours or font sizes. Text colours and highlights are chosen by the name of
 * a colour of the palette; the handwritten note («Caveat») is a mark of its own.
 */

/** Palette names a mark may use. */
export const RICH_ACCENTS = ["terracota", "azul", "cacto", "amarelo", "argila"] as const;
export type RichAccent = (typeof RICH_ACCENTS)[number];

/** Colours that read well as text on the sand background (yellow is for the highlighter only). */
export const RICH_TEXT_COLORS = [
  "terracota",
  "azul",
  "cacto",
  "argila",
] as const satisfies readonly RichAccent[];

export type RichMark = {
  type: "bold" | "italic" | "underline" | "strike" | "code" | "marker" | "accent" | "note" | "link";
  attrs?: { color?: RichAccent; data?: Link } & Record<string, unknown>;
};

export type RichNode = {
  type:
    | "paragraph"
    | "heading"
    | "bulletList"
    | "orderedList"
    | "listItem"
    | "blockquote"
    | "horizontalRule"
    | "hardBreak"
    | "text"
    | "image";
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  text?: string;
  marks?: RichMark[];
};

export type RichDoc = { type: "doc"; content: RichNode[] };

/** One document per language. */
export type RichTranslatable = Record<Language, RichDoc>;

export const emptyDoc = (): RichDoc => ({ type: "doc", content: [{ type: "paragraph" }] });
export const emptyRich = (): RichTranslatable => ({
  pt: emptyDoc(),
  en: emptyDoc(),
  es: emptyDoc(),
});

// Reading ------------------------------------------------------------------------------------------------

/** The plain text of a document (to count characters, to tell an empty one, to search). */
export function docText(node: RichNode | RichDoc | null | undefined): string {
  if (!node) return "";
  if ("text" in node && typeof node.text === "string") return node.text;
  const parts = (node.content ?? []).map((child) => docText(child));
  const block = ["paragraph", "heading", "listItem", "blockquote"].includes(node.type);
  return parts.join(block ? "" : "\n") + (block ? "\n" : "");
}

export const isDocEmpty = (doc: RichDoc | null | undefined) => {
  if (!doc) return true;
  const hasImage = JSON.stringify(doc).includes('"type":"image"');
  return docText(doc).trim() === "" && !hasImage;
};

/** Every library image a document uses. */
export function docImages(doc: RichDoc | RichNode | null | undefined): string[] {
  if (!doc) return [];
  const out: string[] = [];
  const visit = (node: RichNode | RichDoc) => {
    if (node.type === "image") {
      const versionId = (node as RichNode).attrs?.["versionId"];
      if (typeof versionId === "string") out.push(versionId);
    }
    for (const child of node.content ?? []) visit(child);
  };
  visit(doc);
  return out;
}

/** Every link inside a document (for the publish checks). */
export function docLinks(doc: RichDoc | null | undefined): Link[] {
  const out: Link[] = [];
  const visit = (node: RichNode | RichDoc) => {
    for (const mark of (node as RichNode).marks ?? []) {
      if (mark.type === "link" && mark.attrs?.data) out.push(mark.attrs.data);
    }
    for (const child of node.content ?? []) visit(child);
  };
  if (doc) visit(doc);
  return out;
}

// Validation ---------------------------------------------------------------------------------------------

const alignSchema = z.enum(["left", "center", "right"]).nullish();
const accentSchema = z.enum(RICH_ACCENTS);

const markSchema: z.ZodType<RichMark> = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }),
  z.object({ type: z.literal("italic") }),
  z.object({ type: z.literal("underline") }),
  z.object({ type: z.literal("strike") }),
  z.object({ type: z.literal("code") }),
  z.object({ type: z.literal("note") }),
  z.object({ type: z.literal("marker"), attrs: z.object({ color: accentSchema }) }),
  z.object({
    type: z.literal("accent"),
    attrs: z.object({ color: z.enum(RICH_TEXT_COLORS) }),
  }),
  z.object({ type: z.literal("link"), attrs: z.object({ data: linkSchema }).passthrough() }),
]) as z.ZodType<RichMark>;

const nodeSchema: z.ZodType<RichNode> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({
      type: z.literal("text"),
      text: z.string().max(20000),
      marks: z.array(markSchema).max(8).optional(),
    }),
    z.object({ type: z.literal("hardBreak") }),
    z.object({ type: z.literal("horizontalRule") }),
    z.object({
      type: z.literal("paragraph"),
      attrs: z.object({ textAlign: alignSchema }).passthrough().optional(),
      content: z.array(nodeSchema).max(200).optional(),
    }),
    z.object({
      type: z.literal("heading"),
      attrs: z
        .object({ level: z.union([z.literal(2), z.literal(3)]), textAlign: alignSchema })
        .passthrough(),
      content: z.array(nodeSchema).max(200).optional(),
    }),
    z.object({ type: z.literal("blockquote"), content: z.array(nodeSchema).max(50).optional() }),
    z.object({ type: z.literal("bulletList"), content: z.array(nodeSchema).max(100).optional() }),
    z.object({
      type: z.literal("orderedList"),
      attrs: z
        .object({ start: z.number().int().min(1).max(999).optional() })
        .passthrough()
        .optional(),
      content: z.array(nodeSchema).max(100).optional(),
    }),
    z.object({ type: z.literal("listItem"), content: z.array(nodeSchema).max(50).optional() }),
    z.object({
      type: z.literal("image"),
      attrs: z
        .object({
          versionId: z.string().uuid(),
          alt: z.string().max(300).optional().default(""),
          align: z.enum(["left", "center", "right"]).nullish(),
        })
        .passthrough(),
    }),
  ]),
) as z.ZodType<RichNode>;

/** A document of at most `max` characters of text. */
export const richDocSchema = (max: number) =>
  z
    .object({ type: z.literal("doc"), content: z.array(nodeSchema).min(1).max(300) })
    .refine(
      (doc) => docText(doc as RichDoc).length <= max,
      `Use no máximo ${max} caracteres.`,
    ) as z.ZodType<RichDoc>;

/** pt must have text unless the field is optional; en/es may be empty while being written. */
export const richTranslatableSchema = (max: number, optional = false) => {
  const doc = richDocSchema(max);
  return z.object({ pt: doc, en: doc, es: doc }).superRefine((value, ctx) => {
    if (!optional && isDocEmpty(value.pt as RichDoc)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pt"],
        message: "Escreva o texto em português.",
      });
    }
  }) as unknown as z.ZodType<RichTranslatable>;
};

/** The document of a language (the Portuguese one when that language is still empty). */
export const richIn = (value: RichTranslatable | undefined, lang: Language): RichDoc => {
  const own = value?.[lang];
  if (own && !isDocEmpty(own)) return own;
  return value?.pt ?? emptyDoc();
};

export const allRichLanguages = SUPPORTED_LANGUAGES;
