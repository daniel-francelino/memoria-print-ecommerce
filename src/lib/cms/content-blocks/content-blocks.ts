import { z } from "zod";
import type { Json } from "@/lib/shared/supabase/database.types";
import {
  docImages,
  emptyDoc,
  emptyRich,
  isDocEmpty,
  richDocSchema,
  richTranslatableSchema,
  type RichDoc,
  type RichTranslatable,
} from "@/lib/shared/content/richtext";
import {
  SUPPORTED_LANGUAGES,
  emptyTranslatable,
  type Language,
  type Translatable,
} from "@/lib/shared/content/types";

export const CONTENT_BLOCK_KINDS = ["details", "learn_more", "comparison", "size_guide"] as const;
export type ContentBlockKind = (typeof CONTENT_BLOCK_KINDS)[number];

export const kindLabels: Record<ContentBlockKind, string> = {
  details: "Detalhes",
  learn_more: "Saiba mais",
  comparison: "Comparação",
  size_guide: "Guia de tamanhos",
};

export const kindHints: Record<ContentBlockKind, string> = {
  details: "Texto curto na página do produto: tipo, papel, espessura, como é feito.",
  learn_more: "Texto longo numa janela aberta pelo link «Saiba mais». Aceita imagens.",
  comparison: "Cartão recolhível com 2 ou 3 colunas, cada uma com imagem, tópicos e nota.",
  size_guide: "Janela aberta ao lado da escolha de tamanho. Pode ser só uma imagem.",
};

export const NAME_MAX = 80;
export const TITLE_MAX = 120;
export const ALT_MAX = 200;
export const SUBTITLE_MAX = 160;
export const HEADING_MAX = 80;
export const NOTE_MAX = 200;
export const BULLETS_MAX = 1000;
export const COMPARISON_MIN_COLUMNS = 2;
export const COMPARISON_MAX_COLUMNS = 3;

export const BODY_MAX: Record<Exclude<ContentBlockKind, "comparison">, number> = {
  details: 4000,
  learn_more: 20000,
  size_guide: 2000,
};

export type ComparisonColumn = {
  heading: string;
  note: string;
  image_version_id: string | null;
  bullets: RichDoc;
};

export type ComparisonLang = { subtitle: string; columns: ComparisonColumn[] };
export type ComparisonBody = Record<Language, ComparisonLang>;

export type ContentBlock = {
  id: string;
  kind: ContentBlockKind;
  name: string;
  title: Translatable | null;
  body: Json;
  imageVersionId: string | null;
  imageAlt: Translatable;
  version: number;
  updatedAt: string;
  categoryCount: number;
};

export type CategoryBlockLinks = Partial<Record<ContentBlockKind, string>>;

export type BlockCategory = {
  id: string;
  name: string;
  links: CategoryBlockLinks;
};

const id = z.string().uuid();
const nameSchema = z
  .string()
  .trim()
  .min(1, "Dê um nome ao bloco.")
  .max(NAME_MAX, `Use no máximo ${NAME_MAX} caracteres.`);

const translatableText = (max: number, message: string) =>
  z
    .object({
      pt: z.string().trim().max(max),
      en: z.string().trim().max(max),
      es: z.string().trim().max(max),
    })
    .refine((value) => value.pt.length > 0, { path: ["pt"], message });

const optionalTranslatable = (max: number) =>
  z.object({
    pt: z.string().trim().max(max),
    en: z.string().trim().max(max),
    es: z.string().trim().max(max),
  });

const titleSchema = translatableText(TITLE_MAX, "Escreva o título em português.");

export const comparisonColumnSchema = z.object({
  heading: z.string().trim().max(HEADING_MAX),
  note: z.string().trim().max(NOTE_MAX),
  image_version_id: id.nullable(),
  bullets: richDocSchema(BULLETS_MAX),
});

const comparisonLangSchema = z.object({
  subtitle: z.string().trim().max(SUBTITLE_MAX),
  columns: z.array(comparisonColumnSchema).min(COMPARISON_MIN_COLUMNS).max(COMPARISON_MAX_COLUMNS),
});

const comparisonShape = z.object({
  pt: comparisonLangSchema,
  en: comparisonLangSchema,
  es: comparisonLangSchema,
});

export const comparisonBodySchema = comparisonShape.superRefine((body, ctx) => {
  const count = body.pt.columns.length;
  if (body.en.columns.length !== count || body.es.columns.length !== count) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Todos os idiomas devem ter o mesmo número de colunas.",
    });
  }
  body.pt.columns.forEach((column, index) => {
    if (!column.heading) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pt", "columns", index, "heading"],
        message: "Escreva o título da coluna em português.",
      });
    }
  });
});

const common = { id: id.nullable(), name: nameSchema, version: z.number().int().min(0) };

export const saveContentBlockSchema = z
  .discriminatedUnion("kind", [
    z.object({
      ...common,
      kind: z.literal("details"),
      title: z.null(),
      body: richTranslatableSchema(BODY_MAX.details),
      imageVersionId: z.null(),
      imageAlt: optionalTranslatable(ALT_MAX),
    }),
    z.object({
      ...common,
      kind: z.literal("learn_more"),
      title: titleSchema,
      body: richTranslatableSchema(BODY_MAX.learn_more),
      imageVersionId: z.null(),
      imageAlt: optionalTranslatable(ALT_MAX),
    }),
    z.object({
      ...common,
      kind: z.literal("comparison"),
      title: titleSchema,
      body: comparisonBodySchema,
      imageVersionId: z.null(),
      imageAlt: optionalTranslatable(ALT_MAX),
    }),
    z.object({
      ...common,
      kind: z.literal("size_guide"),
      title: z.null(),
      body: richTranslatableSchema(BODY_MAX.size_guide, true),
      imageVersionId: id.nullable(),
      imageAlt: optionalTranslatable(ALT_MAX),
    }),
  ])
  .superRefine((value, ctx) => {
    if (
      value.kind === "size_guide" &&
      value.imageVersionId === null &&
      SUPPORTED_LANGUAGES.every((lang) => isDocEmpty(value.body[lang]))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["imageVersionId"],
        message: "Escolha uma imagem ou escreva um texto.",
      });
    }
  });

export type SaveContentBlockInput = z.infer<typeof saveContentBlockSchema>;

export const deleteContentBlockSchema = z.object({ id });

export const setCategoryBlocksSchema = z.object({
  categoryId: id,
  details: id.nullable(),
  learnMore: id.nullable(),
  comparison: id.nullable(),
  sizeGuide: id.nullable(),
});

export type CategoryBlockSelection = Record<ContentBlockKind, string | null>;

export const emptyComparisonColumn = (): ComparisonColumn => ({
  heading: "",
  note: "",
  image_version_id: null,
  bullets: emptyDoc(),
});

export const emptyComparison = (): ComparisonBody => {
  const lang = (): ComparisonLang => ({
    subtitle: "",
    columns: [emptyComparisonColumn(), emptyComparisonColumn()],
  });
  return { pt: lang(), en: lang(), es: lang() };
};

export const readComparison = (value: unknown): ComparisonBody => {
  const parsed = comparisonShape.safeParse(value);
  return parsed.success ? parsed.data : emptyComparison();
};

export const readRich = (value: unknown): RichTranslatable => {
  const base = emptyRich();
  if (!value || typeof value !== "object") return base;
  const source = value as Partial<Record<Language, RichDoc>>;
  return {
    pt: source.pt ?? base.pt,
    en: source.en ?? base.en,
    es: source.es ?? base.es,
  };
};

export const addComparisonColumn = (body: ComparisonBody): ComparisonBody => {
  if (body.pt.columns.length >= COMPARISON_MAX_COLUMNS) return body;
  const next = { ...body };
  for (const lang of SUPPORTED_LANGUAGES) {
    next[lang] = { ...body[lang], columns: [...body[lang].columns, emptyComparisonColumn()] };
  }
  return next;
};

export const removeComparisonColumn = (body: ComparisonBody, index: number): ComparisonBody => {
  if (body.pt.columns.length <= COMPARISON_MIN_COLUMNS) return body;
  const next = { ...body };
  for (const lang of SUPPORTED_LANGUAGES) {
    next[lang] = { ...body[lang], columns: body[lang].columns.filter((_, at) => at !== index) };
  }
  return next;
};

export const blockImageIds = (
  imageVersionId: string | null,
  body: unknown,
  kind: ContentBlockKind,
): string[] => {
  const ids = new Set<string>();
  if (imageVersionId) ids.add(imageVersionId);
  if (kind === "comparison") {
    const parsed = readComparison(body);
    const columns = SUPPORTED_LANGUAGES.flatMap((lang) => parsed[lang].columns);
    columns.forEach((column) => column.image_version_id && ids.add(column.image_version_id));
  } else {
    const rich = readRich(body);
    for (const lang of SUPPORTED_LANGUAGES) docImages(rich[lang]).forEach((item) => ids.add(item));
  }
  return [...ids];
};

export const toSelection = (links: CategoryBlockLinks): CategoryBlockSelection => ({
  details: links.details ?? null,
  learn_more: links.learn_more ?? null,
  comparison: links.comparison ?? null,
  size_guide: links.size_guide ?? null,
});

export const sameSelection = (a: CategoryBlockSelection, b: CategoryBlockSelection) =>
  CONTENT_BLOCK_KINDS.every((kind) => a[kind] === b[kind]);

export const isContentBlockKind = (value: unknown): value is ContentBlockKind =>
  CONTENT_BLOCK_KINDS.some((kind) => kind === value);

export const readTranslatable = (value: unknown): Translatable => {
  const base = emptyTranslatable();
  if (!value || typeof value !== "object") return base;
  const source = value as Partial<Record<Language, unknown>>;
  return {
    pt: typeof source.pt === "string" ? source.pt : "",
    en: typeof source.en === "string" ? source.en : "",
    es: typeof source.es === "string" ? source.es : "",
  };
};
