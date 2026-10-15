import { z } from "zod";

import { PAGE_COMPONENTS, layoutComponents, appearanceSchema } from "./blocks";
import { linkSchema } from "./link";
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

/** Shape of each group, used when saving and when reading back what is stored. */
export const settingSchemas = {
  contacts: contactsSchema,
  social: socialSchema,
  languages: languagesSchema,
  seo_defaults: seoSchema,
  message_templates: messageTemplatesSchema,
  announcement: announcementSchema,
} satisfies Record<SettingKey, z.ZodTypeAny>;

const version = z.number().int().min(1);

export const saveSettingSchema = z.discriminatedUnion("key", [
  z.object({ key: z.literal("contacts"), value: contactsSchema, version }),
  z.object({ key: z.literal("social"), value: socialSchema, version }),
  z.object({ key: z.literal("languages"), value: languagesSchema, version }),
  z.object({ key: z.literal("seo_defaults"), value: seoSchema, version }),
  z.object({ key: z.literal("message_templates"), value: messageTemplatesSchema, version }),
  z.object({ key: z.literal("announcement"), value: announcementSchema, version }),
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

// Pages, blocks, menus and layouts ---------------------------------------------------------------------

const RESERVED_SLUGS = ["admin", "s", "o", "api", "assets", "robots", "sitemap", "pt", "en", "es"];

const slugPart = z
  .string()
  .trim()
  .toLowerCase()
  .max(60, "Use no máximo 60 caracteres.")
  .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, "Use só letras minúsculas sem acento, números e hífens.")
  .refine((slug) => !RESERVED_SLUGS.includes(slug), "Este endereço é reservado pelo site.");

/**
 * The address of a page in each language. Portuguese is required (except on the home page, which
 * has none); an empty en/es uses the Portuguese one.
 */
export const slugMapSchema = z.object({
  pt: slugPart,
  en: slugPart,
  es: slugPart,
});

const requiredSlugMapSchema = slugMapSchema.refine((value) => value.pt.length >= 2, {
  path: ["pt"],
  message: "Use pelo menos 2 caracteres.",
});

export const pageTitleSchema = translatable(80);

export const pageSeoSchema = z.object({
  title: translatable(70, { optional: true }),
  description: translatable(160, { optional: true }),
  ogImage: z.object({ versionId: z.string().uuid() }).nullable().default(null),
  noindex: z.boolean().default(false),
});

export const createPageSchema = z.object({
  parentId: id.nullable(),
  slug: requiredSlugMapSchema,
  title: pageTitleSchema,
});

export const savePageSchema = z.object({
  pageId: id,
  /** A system page keeps its address: the server refuses a change. */
  slug: slugMapSchema,
  title: pageTitleSchema,
  seo: pageSeoSchema,
  parentId: id.nullable(),
  headerId: id.nullable(),
  footerId: id.nullable(),
  marked: z.boolean(),
  version: z.number().int().min(1),
});

export const deletePageSchema = z.object({ pageId: id });

export const duplicatePageSchema = z.object({
  pageId: id,
  slug: requiredSlugMapSchema,
  title: pageTitleSchema,
});

export const pageIdSchema = z.object({ pageId: id });

const pageComponent = z.enum(
  PAGE_COMPONENTS.map((component) => component.type) as [string, ...string[]],
);

export const addBlockSchema = z.object({
  pageId: id,
  /** A new block of this component, or... */
  component: pageComponent.optional(),
  /** ...a shared block of the library. */
  sharedId: id.optional(),
  /** Where it goes (1 = first); absent = at the end. */
  position: z.number().int().min(1).max(60).optional(),
  /** Content to start from (e.g. when a template fills the page); absent = empty. */
  content: z.record(z.unknown()).optional(),
});

const anchorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(40, "Use no máximo 40 caracteres.")
  .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, "Use só letras minúsculas sem acento, números e hífens.");

/** The content is checked against the fields of the block's component on the server. */
export const saveBlockSchema = z.object({
  blockId: id,
  content: z.record(z.unknown()),
  appearance: appearanceSchema,
  anchor: anchorSchema.nullable(),
  name: z.string().trim().max(80, "Use no máximo 80 caracteres.").nullable(),
  version: z.number().int().min(1),
});

export const setBlockVisibleSchema = z.object({ pageId: id, blockId: id, visible: z.boolean() });

export const reorderBlocksSchema = z.object({ pageId: id, ids: z.array(id).min(1).max(60) });

export const removeBlockSchema = z.object({ pageId: id, blockId: id });
export const duplicateBlockSchema = removeBlockSchema;
export const unshareBlockSchema = removeBlockSchema;

export const shareBlockSchema = z.object({
  blockId: id,
  name: z.string().trim().min(1, "Dê um nome ao bloco.").max(80, "Use no máximo 80 caracteres."),
});

export const deleteSharedBlockSchema = z.object({ blockId: id });

export const menuItemSchema = z.object({
  id,
  parentId: id.nullable(),
  label: translatable(60),
  link: linkSchema,
  visible: z.boolean(),
});

export const createMenuSchema = z.object({
  name: z.string().trim().min(1, "Dê um nome ao menu.").max(80, "Use no máximo 80 caracteres."),
});

export const saveMenuSchema = z.object({
  menuId: id,
  name: z.string().trim().min(1, "Dê um nome ao menu.").max(80, "Use no máximo 80 caracteres."),
  items: z.array(menuItemSchema).max(60, "Use no máximo 60 links."),
  version: z.number().int().min(1),
});

export const deleteMenuSchema = z.object({ menuId: id });

const layoutRegion = z.enum(["header", "footer"]);
const layoutComponent = z.enum([
  ...layoutComponents("header").map((component) => component.type),
  ...layoutComponents("footer").map((component) => component.type),
] as [string, ...string[]]);

export const createLayoutSchema = z.object({
  region: layoutRegion,
  component: layoutComponent,
  name: z.string().trim().min(1, "Dê um nome ao layout.").max(80, "Use no máximo 80 caracteres."),
});

export const saveLayoutSchema = z.object({
  layoutId: id,
  name: z.string().trim().min(1, "Dê um nome ao layout.").max(80, "Use no máximo 80 caracteres."),
  content: z.record(z.unknown()),
  version: z.number().int().min(1),
});

export const layoutIdSchema = z.object({ layoutId: id });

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

const publishedBlock = z.object({
  id,
  component: z.string(),
  schemaVersion: z.number().int().default(1),
  shared: z.boolean().default(false),
  name: z.string().nullable().default(null),
  content: z.record(z.unknown()),
  appearance: z.record(z.unknown()).default({}),
  anchor: z.string().nullable().default(null),
});

const pathsSchema = z.object({ pt: z.string(), en: z.string(), es: z.string() });

export const publishedPagesSchema = z.array(
  z.object({
    id,
    systemKey: z.enum(["home", "catalog"]).nullable().default(null),
    parentId: id.nullable().default(null),
    slug: anyTranslatable,
    paths: pathsSchema,
    title: anyTranslatable,
    seo: z.record(z.unknown()).default({}),
    headerId: id.nullable().default(null),
    footerId: id.nullable().default(null),
    blocks: z.array(publishedBlock),
  }),
);

export const publishedMenusSchema = z.array(
  z.object({
    id,
    name: z.string(),
    items: z.array(
      z.object({
        id,
        parentId: id.nullable().default(null),
        label: anyTranslatable,
        link: z.unknown(),
      }),
    ),
  }),
);

export const publishedLayoutsSchema = z.array(
  z.object({
    id,
    region: z.enum(["header", "footer"]),
    component: z.string(),
    schemaVersion: z.number().int().default(1),
    name: z.string(),
    content: z.record(z.unknown()),
    isDefault: z.boolean().default(false),
  }),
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
