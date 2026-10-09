import { z } from "zod";

import {
  ACCENTS,
  SHOWCASE_STATES,
  SUPPORTED_LANGUAGES,
  TEMPLATE_VARIABLES,
  type SettingKey,
} from "./types";

const language = z.enum(SUPPORTED_LANGUAGES);

/**
 * A text in each language. `pt` is required unless `optional`; `en` and `es` may stay empty while
 * being written (the publish check says which active languages are missing).
 */
const translatable = (max: number, options: { optional?: boolean } = {}) =>
  z.object({
    pt: options.optional
      ? z.string().trim().max(max, `Use no máximo ${max} caracteres.`)
      : z
          .string()
          .trim()
          .min(1, "Escreva o texto em português.")
          .max(max, `Use no máximo ${max} caracteres.`),
    en: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
    es: z.string().trim().max(max, `Use no máximo ${max} caracteres.`),
  });

const httpsUrl = z
  .string()
  .trim()
  .max(200, "Use no máximo 200 caracteres.")
  .url("Escreva um endereço completo, começando com https://")
  .refine((value) => value.startsWith("https://"), "O endereço precisa começar com https://");

const optionalHttpsUrl = z.union([z.literal(""), httpsUrl]);

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
  .nullable();

const VARIABLE = /\{\{\s*([^}]*?)\s*\}\}/g;

/** Unknown `{{variables}}` would reach the visitor as they are: they block saving. */
const knownVariables = (text: string) =>
  [...text.matchAll(VARIABLE)].every((match) =>
    (TEMPLATE_VARIABLES as readonly string[]).includes(match[1] ?? ""),
  );

const template = translatable(300).superRefine((value, ctx) => {
  for (const lang of SUPPORTED_LANGUAGES) {
    if (!knownVariables(value[lang])) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [lang],
        message: `Variável desconhecida. Use apenas ${TEMPLATE_VARIABLES.map((name) => `{{${name}}}`).join(" ou ")}.`,
      });
    }
  }
});

export const contactsSchema = z.object({
  whatsapp: z
    .string()
    .trim()
    .regex(/^\d{8,15}$/, "Use somente números, com o código do país (ex.: 351912345678)."),
  email: z.string().trim().max(120, "Use no máximo 120 caracteres.").email("O email não é válido."),
  siteUrl: httpsUrl,
});

export const socialSchema = z.object({
  instagram: optionalHttpsUrl,
  pinterest: optionalHttpsUrl,
  tiktok: optionalHttpsUrl,
});

export const languagesSchema = z
  .object({
    active: z
      .array(language)
      .min(1)
      .refine((active) => active.includes("pt"), "O português está sempre ativo.")
      .refine((active) => new Set(active).size === active.length, "Idioma repetido."),
    fallback: language,
  })
  .refine((value) => value.active.includes(value.fallback), {
    path: ["fallback"],
    message: "Escolha um idioma ativo.",
  });

export const seoSchema = z.object({
  title: translatable(70),
  description: translatable(160),
  ogImage: z.object({ versionId: z.string().uuid() }).nullable().default(null),
});

export const messageTemplatesSchema = z.object({
  generic: template,
  custom: template,
  perPrint: template,
});

export const announcementSchema = z
  .object({
    enabled: z.boolean(),
    text: translatable(140, { optional: true }),
    startsOn: date,
    endsOn: date,
  })
  .superRefine((value, ctx) => {
    if (value.enabled && !value.text.pt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["text", "pt"],
        message: "Escreva o aviso em português para exibi-lo.",
      });
    }
    if (value.startsOn && value.endsOn && value.endsOn < value.startsOn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsOn"],
        message: "O fim não pode ser antes do início.",
      });
    }
  });

export const navigationSchema = z.object({
  collections: translatable(30),
  custom: translatable(30),
  brand: translatable(30),
  story: translatable(30),
  headerCta: translatable(30),
});

export const footerSchema = z.object({ tagline: translatable(160) });

export const labelsSchema = z.object({ printCta: translatable(40), close: translatable(20) });

/** Shape of each group, used when saving and when reading back what is stored. */
export const settingSchemas = {
  contacts: contactsSchema,
  social: socialSchema,
  languages: languagesSchema,
  seo_defaults: seoSchema,
  message_templates: messageTemplatesSchema,
  announcement: announcementSchema,
  navigation: navigationSchema,
  footer: footerSchema,
  labels: labelsSchema,
} satisfies Record<SettingKey, z.ZodTypeAny>;

const version = z.number().int().min(1);

export const saveSettingSchema = z.discriminatedUnion("key", [
  z.object({ key: z.literal("contacts"), value: contactsSchema, version }),
  z.object({ key: z.literal("social"), value: socialSchema, version }),
  z.object({ key: z.literal("languages"), value: languagesSchema, version }),
  z.object({ key: z.literal("seo_defaults"), value: seoSchema, version }),
  z.object({ key: z.literal("message_templates"), value: messageTemplatesSchema, version }),
  z.object({ key: z.literal("announcement"), value: announcementSchema, version }),
  z.object({ key: z.literal("navigation"), value: navigationSchema, version }),
  z.object({ key: z.literal("footer"), value: footerSchema, version }),
  z.object({ key: z.literal("labels"), value: labelsSchema, version }),
]);

export type SaveSettingInput = z.infer<typeof saveSettingSchema>;

export const publishSchema = z.object({
  draftHash: z.string().regex(/^[0-9a-f]{32}$/),
  note: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

export const revertSchema = z.object({
  releaseId: z.string().uuid(),
  note: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

export const listReleasesSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(20),
});

// Catalog showcase ---------------------------------------------------------------------------------

const id = z.string().uuid();
const listingVersion = z.number().int().min(0);
const accent = z.enum(ACCENTS);

export const listingKindSchema = z.enum(["collection", "product"]);

export const saveCollectionListingSchema = z.object({
  collectionId: id,
  published: z.boolean(),
  featured: z.boolean(),
  accent: accent.nullable(),
  /** Empty pt = the ERP description. */
  description: translatable(600, { optional: true }),
  /** Null = the ERP cover. */
  coverVersionId: id.nullable(),
  version: listingVersion,
});

export const saveProductListingSchema = z.object({
  productId: id,
  published: z.boolean(),
  featured: z.boolean(),
  /** Empty pt = the ERP name. */
  title: translatable(80, { optional: true }),
  text: translatable(300, { optional: true }),
  /** Empty pt = the alternative text of the image in the ERP gallery. */
  alt: translatable(200, { optional: true }),
  /** Null = the main image of the product. */
  imageVersionId: id.nullable(),
  showPrice: z.boolean(),
  version: listingVersion,
});

export type SaveCollectionListingInput = z.infer<typeof saveCollectionListingSchema>;
export type SaveProductListingInput = z.infer<typeof saveProductListingSchema>;

export const setListingPublishedSchema = z.object({
  kind: listingKindSchema,
  id,
  published: z.boolean(),
});

export const reorderListingsSchema = z.object({
  kind: listingKindSchema,
  ids: z.array(id).min(1).max(500),
});

export const showcaseItemSchema = z.object({ id });

export const listShowcaseProductsSchema = z.object({
  search: z.string().trim().max(80).optional(),
  /** A collection id, or "none" for products without a collection. */
  collection: z.union([id, z.literal("none")]).optional(),
  offer: z.enum(["authorial", "custom"]).optional(),
  state: z.enum(SHOWCASE_STATES).default("all"),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
});

// What a release holds, checked when the public site reads it.
const publishedImage = z
  .object({ versionId: id, width: z.number().nullable(), height: z.number().nullable() })
  .nullable();

const anyTranslatable = z.object({ pt: z.string(), en: z.string(), es: z.string() });

export const publishedShowcaseSchema = z.object({
  collections: z.array(
    z.object({
      id,
      slug: z.string(),
      name: z.string(),
      launchDate: z.string().nullable(),
      featured: z.boolean(),
      sortOrder: z.number(),
      accent: accent.nullable(),
      description: anyTranslatable,
      cover: publishedImage,
    }),
  ),
  products: z.array(
    z.object({
      id,
      artCode: z.string(),
      offer: z.enum(["authorial", "custom"]),
      collectionId: id.nullable(),
      featured: z.boolean(),
      sortOrder: z.number(),
      title: anyTranslatable,
      text: anyTranslatable,
      alt: anyTranslatable,
      image: publishedImage,
      price: z.object({ fromCents: z.number().int() }).nullable(),
    }),
  ),
});

// Pages and blocks -----------------------------------------------------------------------------------

export const pageKeySchema = z.enum(["home", "catalog"]);

export const pageSeoSchema = z.object({
  title: translatable(70, { optional: true }),
  description: translatable(160, { optional: true }),
});

export const savePageSeoSchema = z.object({
  page: pageKeySchema,
  seo: pageSeoSchema,
  version: z.number().int().min(1),
});

/** The content is checked against the fields of the block's type on the server. */
export const saveBlockSchema = z.object({
  blockId: id,
  content: z.record(z.unknown()),
  version: z.number().int().min(1),
});

export const setBlockVisibleSchema = z.object({ blockId: id, visible: z.boolean() });

export const reorderBlocksSchema = z.object({
  page: pageKeySchema,
  ids: z.array(id).min(1).max(50),
});

export const pageSchema = z.object({ page: pageKeySchema });

export const publishedPagesSchema = z
  .object({
    home: z.object({
      seo: z.object({ title: anyTranslatable, description: anyTranslatable }),
      blocks: z.array(z.object({ type: z.string(), content: z.record(z.unknown()) })),
    }),
    catalog: z.object({
      seo: z.object({ title: anyTranslatable, description: anyTranslatable }),
      blocks: z.array(z.object({ type: z.string(), content: z.record(z.unknown()) })),
    }),
  })
  .nullable();

export const siteMediaVersionSchema = z.object({ versionId: id });

export const siteImagePicturesSchema = z.object({ ids: z.array(id).max(100) });

export const publishedMediaSchema = z.record(
  z.object({ small: z.string(), large: z.string(), width: z.number(), height: z.number() }),
);

// Redirects ------------------------------------------------------------------------------------------

export const saveRedirectSchema = z.object({
  id: id.nullable(),
  from: z
    .string()
    .trim()
    .min(1, "Indique o endereço antigo.")
    .max(200, "Use no máximo 200 caracteres.")
    .regex(
      /^\/[A-Za-z0-9._~%!$&'()*+,;=:@/-]*$/,
      "Comece com / e use só letras, números e - _ . /",
    ),
  to: z
    .string()
    .trim()
    .min(1, "Indique o destino.")
    .max(500, "Use no máximo 500 caracteres.")
    .refine(
      (value) =>
        /^\/[A-Za-z0-9._~%!$&'()*+,;=:@/#?-]*$/.test(value) || /^https:\/\/\S+$/.test(value),
      "Use um endereço do site (começando com /) ou completo (começando com https://).",
    ),
  status: z.union([z.literal(301), z.literal(302)]),
  note: z.string().trim().max(200, "Use no máximo 200 caracteres.").optional(),
  version: z.number().int().min(0),
});

export const redirectIdSchema = z.object({ id });

export const publishedRedirectsSchema = z.array(
  z.object({ from: z.string(), to: z.string(), status: z.union([z.literal(301), z.literal(302)]) }),
);
