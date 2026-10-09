import { z } from "zod";

import { SUPPORTED_LANGUAGES, type Language, type Translatable } from "./types";

/**
 * Blocks of the pages (docs/cms-site.md, section 8.2). Each block type matches a section of the
 * site and describes its fields once: the editor, the validation (client, server, publication)
 * and the conversion to the props of the site component all come from these definitions.
 *
 * Field keys are the prop names of the components (`HomeTranslation`, `CatalogTranslation`), so a
 * block's content, read in one language, is exactly what the component receives.
 */

export type TextField = {
  key: string;
  label: string;
  kind: "text" | "long";
  max: number;
  hint?: string;
};

export type GroupField = { key: string; label: string; kind: "group"; fields: TextField[] };

export type ListField = {
  key: string;
  label: string;
  kind: "list";
  /** Label of one entry («Referência»). */
  itemLabel: string;
  itemKind: "text" | "long";
  max: number;
  min: number;
  maxItems: number;
  hint?: string;
};

export type ItemsField = {
  key: string;
  label: string;
  kind: "items";
  itemLabel: string;
  fields: TextField[];
  min: number;
  maxItems: number;
  hint?: string;
};

/**
 * Images at fixed positions of a section (a gallery), each with its alternative text. A slot without
 * a library image keeps the image that is in the code at that position. Read in one language it
 * gives `altKey` (the texts, as the component expects them) and `key` (the images).
 */
export type SlotsField = {
  key: string;
  altKey: string;
  label: string;
  kind: "slots";
  itemLabel: string;
  count: number;
  altMax: number;
  hint?: string;
};

/** One image (null = the image in the code); its alternative text is another field. */
export type ImageField = { key: string; label: string; kind: "image"; hint?: string };

export type FieldDef = TextField | GroupField | ListField | ItemsField | SlotsField | ImageField;

/** A library image used by the content (its public address is resolved when publishing). */
export type ImageRef = { versionId: string };

export type PageKey = "home" | "catalog";

export type BlockDef = {
  type: string;
  page: PageKey;
  label: string;
  description: string;
  /** Anchor of the section on the site; it belongs to the type and is not editable. */
  anchor?: string;
  /** Always shown, in its place (the page does not work without it). */
  locked?: boolean;
  fields: FieldDef[];
};

const text = (key: string, label: string, max: number, hint?: string): TextField => ({
  key,
  label,
  kind: "text",
  max,
  ...(hint ? { hint } : {}),
});
const long = (key: string, label: string, max: number, hint?: string): TextField => ({
  key,
  label,
  kind: "long",
  max,
  ...(hint ? { hint } : {}),
});

export const BLOCKS = [
  {
    type: "hero",
    page: "home",
    label: "Abertura",
    description: "Primeira seção: título, subtítulo, botões e colagem de prints.",
    fields: [
      text("eyebrow", "Frase manuscrita de cima", 60),
      text("titleTop", "Título — linha 1", 40),
      text("titleBottomPre", "Título — linha 2 (antes do destaque)", 40),
      text("titleHighlight", "Palavra destacada", 30, "Aparece sublinhada no fim da linha 2."),
      long("subtitle", "Subtítulo", 220),
      text("subtitle2", "Frase de fecho", 60),
      text("ctaPrimary", "Botão principal", 40),
      text("ctaSecondary", "Botão secundário", 40),
      long("imageAlt", "Texto alternativo da colagem", 300),
      text("caption", "Legenda manuscrita", 40),
    ],
  },
  {
    type: "manifesto",
    page: "home",
    label: "Manifesto",
    description: "Duas linhas de impacto e um parágrafo.",
    fields: [
      text("line1", "Linha 1", 80),
      text("line2", "Linha 2", 80),
      long("text", "Texto", 400),
    ],
  },
  {
    type: "paths",
    page: "home",
    label: "Caminhos",
    description: "Os dois caminhos: coleções autorais e print personalizado.",
    anchor: "paths",
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      {
        key: "signature",
        label: "Cartão «prints autorais»",
        kind: "group",
        fields: [
          text("eyebrow", "Frase manuscrita", 60),
          text("heading", "Título", 100),
          long("text", "Texto", 300),
          text("cta", "Botão", 40),
        ],
      },
      {
        key: "custom",
        label: "Cartão «prints personalizados»",
        kind: "group",
        fields: [
          text("eyebrow", "Frase manuscrita", 60),
          text("heading", "Título", 100),
          long("text", "Texto", 300),
          text("cta", "Botão", 40),
        ],
      },
    ],
  },
  {
    type: "collections",
    page: "home",
    label: "Coleções",
    description: "Apresentação das coleções, com prints sorteados do catálogo.",
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      long("text", "Texto", 300),
      text("viewAll", "Link «ver tudo»", 40),
    ],
  },
  {
    type: "custom",
    page: "home",
    label: "Personalizado",
    description: "Como nasce um print personalizado: referências, passos e exemplos.",
    anchor: "custom",
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      long("text", "Texto", 400),
      text("referencesLabel", "Introdução das referências", 60),
      {
        key: "references",
        label: "Referências",
        kind: "list",
        itemLabel: "Referência",
        itemKind: "text",
        max: 50,
        min: 1,
        maxItems: 8,
      },
      {
        key: "steps",
        label: "Passos",
        kind: "items",
        itemLabel: "Passo",
        fields: [text("title", "Título", 60), long("text", "Texto", 200)],
        min: 4,
        maxItems: 4,
        hint: "Sempre quatro passos (cada um tem o seu desenho no site).",
      },
      text("cta", "Botão", 50),
      text("ctaNote", "Nota sob o botão", 80),
      {
        key: "images",
        altKey: "imagesAlt",
        label: "Imagens de exemplo",
        kind: "slots",
        itemLabel: "Imagem",
        count: 6,
        altMax: 300,
        hint: "Seis imagens, pela ordem do carrossel. Sem imagem escolhida, fica a que está hoje no site.",
      },
    ],
  },
  {
    type: "markets",
    page: "home",
    label: "Feiras",
    description: "A marca nos mercados: texto, convite e galeria de fotos e vídeo.",
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 120),
      long("text", "Texto", 400),
      long("invitation", "Convite", 300),
      text("caption", "Legenda manuscrita", 60),
      text("videoLabel", "Descrição do vídeo (acessibilidade)", 120),
      text("prevLabel", "Botão «anterior» (acessibilidade)", 20),
      text("nextLabel", "Botão «seguinte» (acessibilidade)", 20),
      text("goToLabel", "Botão «ver imagem» (acessibilidade)", 30),
      {
        key: "photos",
        altKey: "photosAlt",
        label: "Fotos da galeria",
        kind: "slots",
        itemLabel: "Foto",
        count: 9,
        altMax: 300,
        hint: "Nove fotos, pela ordem da galeria (o vídeo continua o mesmo). Sem imagem escolhida, fica a que está hoje no site.",
      },
    ],
  },
  {
    type: "values",
    page: "home",
    label: "Valores",
    description: "A marca: três valores, cada um com o seu desenho.",
    anchor: "values",
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 160),
      {
        key: "items",
        label: "Valores",
        kind: "items",
        itemLabel: "Valor",
        fields: [text("title", "Título", 60), long("text", "Texto", 200)],
        min: 3,
        maxItems: 3,
        hint: "Sempre três (sol, folha e onda, por esta ordem).",
      },
    ],
  },
  {
    type: "story",
    page: "home",
    label: "História",
    description: "A história da marca, com as fotografias de então e de agora.",
    anchor: "story",
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 160),
      {
        key: "paragraphs",
        label: "Parágrafos",
        kind: "list",
        itemLabel: "Parágrafo",
        itemKind: "long",
        max: 700,
        min: 1,
        maxItems: 6,
      },
      {
        key: "imageThen",
        label: "Fotografia «então»",
        kind: "image",
        hint: "Sem imagem escolhida, fica a que está hoje no site.",
      },
      {
        key: "imageNow",
        label: "Fotografia «agora»",
        kind: "image",
        hint: "Sem imagem escolhida, fica a que está hoje no site.",
      },
      long("imageAlt", "Texto alternativo das fotografias", 300),
      text("captionThen", "Legenda «então»", 40),
      text("captionNow", "Legenda «agora»", 40),
    ],
  },
  {
    type: "quote",
    page: "home",
    label: "Citação",
    description: "Uma frase em destaque.",
    fields: [long("quote", "Citação", 200)],
  },
  {
    type: "finalCta",
    page: "home",
    label: "Convite final",
    description: "Fecho da página com os dois botões.",
    fields: [
      text("heading1", "Título — linha 1", 60),
      text("heading2", "Título — linha 2", 60),
      long("text", "Texto", 300),
      text("ctaSignature", "Botão «coleções»", 40),
      text("ctaCustom", "Botão «personalizado»", 50),
    ],
  },
  {
    type: "catalogHeader",
    page: "catalog",
    label: "Cabeçalho e pesquisa",
    description: "Topo do catálogo, caixa de pesquisa, filtros e mensagem sem resultados.",
    locked: true,
    fields: [
      text("eyebrow", "Frase manuscrita", 60),
      text("heading", "Título", 80),
      long("text", "Texto", 400),
      text("searchLabel", "Rótulo da pesquisa", 40),
      text("searchPlaceholder", "Exemplo na caixa de pesquisa", 60),
      text("filterAllLabel", "Filtro «todas»", 20),
      long("noResults", "Sem resultados", 300),
    ],
  },
  {
    type: "catalogCustom",
    page: "catalog",
    label: "Convite ao personalizado",
    description: "Caixa no fim do catálogo, para quem não encontrou o que procurava.",
    fields: [text("heading", "Título", 80), long("text", "Texto", 300), text("cta", "Botão", 50)],
  },
] as const satisfies readonly BlockDef[];

export type BlockType = (typeof BLOCKS)[number]["type"];

export const BLOCK_TYPES = BLOCKS.map((block) => block.type) as BlockType[];

export const blockDef = (type: string): BlockDef | undefined =>
  (BLOCKS as readonly BlockDef[]).find((block) => block.type === type);

export const pageLabels: Record<PageKey, string> = { home: "Início", catalog: "Catálogo" };
export const pagePaths: Record<PageKey, string> = { home: "/", catalog: "/catalog" };

/** Whether the blocks of the page can change order (the catalogue has a fixed layout). */
export const pageReorderable: Record<PageKey, boolean> = { home: true, catalog: false };

/** Content of a block: per field, a translatable text, a list of them, or groups of them. */
export type BlockContent = Record<string, unknown>;

// Validation -------------------------------------------------------------------------------------

/** pt required (it is the reference language); en/es may be empty while being written. */
const translatable = (max: number) =>
  z.object({
    pt: z
      .string()
      .trim()
      .min(1, "Escreva o texto em português.")
      .max(max, `Use no máximo ${max} caracteres.`),
    en: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    es: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
  });

const countMessage = (min: number, max: number) =>
  min === max ? `Precisa ter exatamente ${min}.` : `Entre ${min} e ${max}.`;

const imageRef = z.object({ versionId: z.string().uuid() }).nullable();

const fieldSchema = (field: FieldDef): z.ZodTypeAny => {
  switch (field.kind) {
    case "image":
      return imageRef;
    case "slots":
      return z
        .array(z.object({ image: imageRef, alt: translatable(field.altMax) }))
        .length(field.count, `Precisa ter exatamente ${field.count}.`);
    case "text":
    case "long":
      return translatable(field.max);
    case "group":
      return z.object(
        Object.fromEntries(field.fields.map((sub) => [sub.key, translatable(sub.max)])),
      );
    case "list":
      return z
        .array(translatable(field.max))
        .min(field.min, countMessage(field.min, field.maxItems))
        .max(field.maxItems, countMessage(field.min, field.maxItems));
    case "items":
      return z
        .array(
          z.object(Object.fromEntries(field.fields.map((sub) => [sub.key, translatable(sub.max)]))),
        )
        .min(field.min, countMessage(field.min, field.maxItems))
        .max(field.maxItems, countMessage(field.min, field.maxItems));
  }
};

/** Schema of a block's content (unknown types have none). */
export const blockSchema = (type: string) => {
  const def = blockDef(type);
  if (!def) return null;
  return z.object(Object.fromEntries(def.fields.map((field) => [field.key, fieldSchema(field)])));
};

// Reading and writing per language ---------------------------------------------------------------

const read = (value: unknown, lang: Language) =>
  value && typeof value === "object" ? String((value as Record<string, unknown>)[lang] ?? "") : "";

/** The content of a block in one language: exactly the props its site section receives. */
export function localizeBlock(type: string, content: BlockContent, lang: Language) {
  const def = blockDef(type);
  if (!def) return {};
  const out: Record<string, unknown> = {};
  for (const field of def.fields) {
    const value = content[field.key];
    switch (field.kind) {
      case "image":
        out[field.key] = (value as ImageRef | null | undefined) ?? null;
        break;
      case "slots": {
        // Releases made before the galleries had images kept only the texts, under `altKey`.
        const slots = Array.isArray(value)
          ? (value as { image?: ImageRef | null; alt?: unknown }[])
          : ((content[field.altKey] as unknown[] | undefined) ?? []).map((alt) => ({
              image: null,
              alt,
            }));
        out[field.altKey] = slots.map((slot) => read(slot.alt, lang));
        out[field.key] = slots.map((slot) => slot.image ?? null);
        break;
      }
      case "text":
      case "long":
        out[field.key] = read(value, lang);
        break;
      case "group":
        out[field.key] = Object.fromEntries(
          field.fields.map((sub) => [
            sub.key,
            read((value as Record<string, unknown> | undefined)?.[sub.key], lang),
          ]),
        );
        break;
      case "list":
        out[field.key] = Array.isArray(value) ? value.map((item) => read(item, lang)) : [];
        break;
      case "items":
        out[field.key] = Array.isArray(value)
          ? value.map((item: Record<string, unknown>, index) => ({
              // The steps are numbered by their position (01, 02…).
              ...(def.type === "custom" ? { number: String(index + 1).padStart(2, "0") } : {}),
              ...Object.fromEntries(
                field.fields.map((sub) => [sub.key, read(item[sub.key], lang)]),
              ),
            }))
          : [];
        break;
    }
  }
  return out;
}

const join = (values: Record<Language, unknown>): Translatable =>
  Object.fromEntries(
    SUPPORTED_LANGUAGES.map((lang) => [lang, String(values[lang] ?? "")]),
  ) as Translatable;

/**
 * The opposite of `localizeBlock`: builds a block's content from the props of each language (used
 * to bring the texts that live in the code into the CMS).
 */
export function blockFromProps(type: string, props: Record<Language, Record<string, unknown>>) {
  const def = blockDef(type);
  if (!def) return {};
  const at = (lang: Language, ...path: (string | number)[]) =>
    path.reduce<unknown>(
      (value, key) => (value as Record<string | number, unknown> | undefined)?.[key],
      props[lang],
    );
  const perLang = (...path: (string | number)[]) =>
    join(
      Object.fromEntries(SUPPORTED_LANGUAGES.map((lang) => [lang, at(lang, ...path)])) as Record<
        Language,
        unknown
      >,
    );
  const content: BlockContent = {};
  for (const field of def.fields) {
    switch (field.kind) {
      case "image":
        content[field.key] = null;
        break;
      case "slots": {
        const count = ((at("pt", field.altKey) as unknown[]) ?? []).length;
        content[field.key] = Array.from({ length: count }, (_, index) => ({
          image: null,
          alt: perLang(field.altKey, index),
        }));
        break;
      }
      case "text":
      case "long":
        content[field.key] = perLang(field.key);
        break;
      case "group":
        content[field.key] = Object.fromEntries(
          field.fields.map((sub) => [sub.key, perLang(field.key, sub.key)]),
        );
        break;
      case "list": {
        const count = ((at("pt", field.key) as unknown[]) ?? []).length;
        content[field.key] = Array.from({ length: count }, (_, index) => perLang(field.key, index));
        break;
      }
      case "items": {
        const count = ((at("pt", field.key) as unknown[]) ?? []).length;
        content[field.key] = Array.from({ length: count }, (_, index) =>
          Object.fromEntries(
            field.fields.map((sub) => [sub.key, perLang(field.key, index, sub.key)]),
          ),
        );
        break;
      }
    }
  }
  return content;
}

/** Every translatable text of a block, with a readable label (for the publication checks). */
export function blockTexts(type: string, content: BlockContent) {
  const def = blockDef(type);
  if (!def) return [];
  const texts: { label: string; value: Translatable }[] = [];
  const asT = (value: unknown) => (value ?? { pt: "", en: "", es: "" }) as Translatable;
  for (const field of def.fields) {
    const value = content[field.key];
    switch (field.kind) {
      case "image":
        break;
      case "slots":
        (Array.isArray(value) ? value : []).forEach((slot: { alt?: unknown }, index) =>
          texts.push({
            label: `${field.itemLabel} ${index + 1} › texto alternativo`,
            value: asT(slot.alt),
          }),
        );
        break;
      case "text":
      case "long":
        texts.push({ label: field.label, value: asT(value) });
        break;
      case "group":
        for (const sub of field.fields) {
          texts.push({
            label: `${field.label} › ${sub.label}`,
            value: asT((value as Record<string, unknown> | undefined)?.[sub.key]),
          });
        }
        break;
      case "list":
        (Array.isArray(value) ? value : []).forEach((item, index) =>
          texts.push({ label: `${field.itemLabel} ${index + 1}`, value: asT(item) }),
        );
        break;
      case "items":
        (Array.isArray(value) ? value : []).forEach((item: Record<string, unknown>, index) => {
          for (const sub of field.fields) {
            texts.push({
              label: `${field.itemLabel} ${index + 1} › ${sub.label}`,
              value: asT(item[sub.key]),
            });
          }
        });
        break;
    }
  }
  return texts;
}

/** Library images a block uses. */
export function blockImages(type: string, content: BlockContent): string[] {
  const def = blockDef(type);
  if (!def) return [];
  const ids: string[] = [];
  for (const field of def.fields) {
    const value = content[field.key];
    if (field.kind === "image" && value) ids.push((value as ImageRef).versionId);
    if (field.kind === "slots" && Array.isArray(value)) {
      for (const slot of value as { image?: ImageRef | null }[]) {
        if (slot.image) ids.push(slot.image.versionId);
      }
    }
  }
  return ids;
}
