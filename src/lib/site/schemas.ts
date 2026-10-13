import { z } from "zod";

import { GENERIC_BLOCKS } from "./blocks";
import {
  ACCENTS,
  REQUEST_STATUSES,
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
    // Releases and working copies from before phase 6 do not have it.
    inUrl: z.boolean().default(false),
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
  /** Start later (ISO date and time); absent = now. Between 5 minutes and 90 days ahead. */
  liveFrom: z.string().datetime({ offset: true }).optional(),
});

export const cancelScheduleSchema = z.object({ releaseId: z.string().uuid() });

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

export const setListingsPublishedSchema = z.object({
  kind: listingKindSchema,
  ids: z.array(id).min(1).max(100),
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
  offer: z.enum(["authorial", "custom", "resale"]).optional(),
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
      offer: z.enum(["authorial", "custom", "resale"]),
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

/** A fixed page (home, catalog) or the generated key of a new one. */
export const pageRefSchema = z.union([pageKeySchema, z.string().uuid()]);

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
  page: pageRefSchema,
  ids: z.array(id).min(1).max(50),
});

export const pageSchema = z.object({ page: pageRefSchema });

// New pages (phase 6) --------------------------------------------------------------------------------

const RESERVED_SLUGS = [
  "catalog",
  "admin",
  "s",
  "api",
  "assets",
  "robots",
  "sitemap",
  "pt",
  "en",
  "es",
];

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Use pelo menos 2 caracteres.")
  .max(60, "Use no máximo 60 caracteres.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use só letras minúsculas sem acento, números e hífens.")
  .refine((slug) => !RESERVED_SLUGS.includes(slug), "Este endereço é reservado pelo site.");

export const pageTitleSchema = translatable(80);

export const createPageSchema = z.object({ slug: slugSchema, title: pageTitleSchema });

export const savePageSchema = z.object({
  page: z.string().uuid(),
  slug: slugSchema,
  title: pageTitleSchema,
  seo: pageSeoSchema,
  published: z.boolean(),
  version: z.number().int().min(1),
});

export const deletePageSchema = z.object({ page: z.string().uuid() });

export const addBlockSchema = z.object({
  page: z.string().uuid(),
  type: z.enum(GENERIC_BLOCKS.map((block) => block.type) as [string, ...string[]]),
});

export const deleteBlockSchema = z.object({ blockId: id });

// Upcoming fairs and custom print requests (phase 6) -------------------------------------------------------

export const saveFairListingSchema = z.object({
  fairId: id,
  published: z.boolean(),
  place: z.string().trim().max(120, "Use no máximo 120 caracteres."),
  note: translatable(160, { optional: true }),
  version: z.number().int().min(0),
});

export const listRequestsSchema = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  search: z.string().trim().max(80).optional(),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(20),
});

export const updateRequestSchema = z.object({
  id,
  status: z.enum(REQUEST_STATUSES),
  note: z.string().trim().max(1000, "Use no máximo 1000 caracteres."),
  version: z.number().int().min(1),
});

export const requestIdSchema = z.object({ id });

/** What the form of the public site will send (docs/cms-site.md, phase 6). */
export const submitCustomRequestSchema = z
  .object({
    name: z.string().trim().min(2, "Escreva o seu nome.").max(120),
    email: z.union([z.literal(""), z.string().trim().max(254).email("O email não é válido.")]),
    phone: z.union([
      z.literal(""),
      z
        .string()
        .trim()
        .regex(/^\+?[0-9 ()./-]{6,25}$/, "O telefone não é válido."),
    ]),
    language,
    message: z.string().trim().min(10, "Conte um pouco mais sobre a memória.").max(2000),
    print: z.string().trim().max(120).default(""),
    consent: z.literal(true, {
      errorMap: () => ({ message: "Precisamos da sua autorização para responder." }),
    }),
    /** Never shown to people: robots fill it. */
    website: z.string().max(200).default(""),
  })
  .refine((value) => value.email || value.phone, {
    path: ["email"],
    message: "Deixe um email ou um telefone para a resposta.",
  });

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

const publishedPage = z.object({
  seo: z.object({ title: anyTranslatable, description: anyTranslatable }),
  blocks: z.array(z.object({ type: z.string(), content: z.record(z.unknown()) })),
});

export const publishedCustomPagesSchema = z.array(
  publishedPage.extend({ key: z.string(), slug: z.string(), title: anyTranslatable }),
);

export const publishedFairsSchema = z.array(
  z.object({
    id,
    name: z.string(),
    startsOn: z.string(),
    endsOn: z.string(),
    place: z.string(),
    note: anyTranslatable,
  }),
);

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
