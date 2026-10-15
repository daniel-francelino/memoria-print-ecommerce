import { z } from "zod";

import { sortParams } from "@/lib/shared/list-sort";
import { saveGallerySchema } from "@/lib/shared/media/schemas";
import { ActiveStatus, Offer, Supply } from "@/lib/erp/catalog/types";
import { ALL } from "@/lib/shared/enums";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const nameOf = (label: string, min: number, max: number) =>
  z.string().trim().min(min, `Indique ${label}.`).max(max, `Use no máximo ${max} caracteres.`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .optional()
    .transform((value) => value || undefined);

const pageParams = {
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  ...sortParams,
};

// Categories ----------------------------------------------------------------

export const SKU_MAX_LENGTH = 40;
export const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/;
export const SKU_MESSAGE =
  "O SKU deve ter 3 a 40 caracteres: letras, números, ponto, hífen ou sublinhado.";

export const listCategoriesSchema = z.object({
  ...pageParams,
  status: z.nativeEnum(ActiveStatus).or(z.literal(ALL)),
});

export const categoryFormSchema = z.object({
  name: nameOf("o nome da categoria", 2, 60),
  description: optionalText(200),
});

export const updateCategorySchema = categoryFormSchema.extend({ id });

export const attributeFormSchema = z.object({
  name: nameOf("o nome do atributo", 2, 40),
  required: z.boolean(),
});

export const saveAttributeSchema = attributeFormSchema.extend({
  id: id.nullable().optional(),
  categoryId: id,
});

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

export const optionFormSchema = z.object({
  name: nameOf("o nome da opção", 1, 40),
  shortCode: emptyToUndefined(
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{1,12}$/, "Use 1 a 12 letras ou números, sem espaços."),
  ),
  swatch: emptyToUndefined(
    z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #RRGGBB."),
  ),
});

export const saveOptionSchema = optionFormSchema.extend({
  id: id.nullable().optional(),
  attributeId: id,
});

/** Whole attribute tree of a category, in display order; `id: null` marks new rows. */
export const structureAttributesSchema = z
  .array(
    attributeFormSchema.extend({
      id: id.nullable(),
      status: z.nativeEnum(ActiveStatus),
      options: z
        .array(
          optionFormSchema.extend({
            id: id.nullable(),
            status: z.nativeEnum(ActiveStatus),
          }),
        )
        .max(100),
    }),
  )
  .max(6);

/** Category fields plus, when they changed, its attribute tree: one request saves both. */
export const saveCategorySchema = updateCategorySchema.extend({
  attributes: structureAttributesSchema.optional(),
});

export const setStatusSchema = z.object({ id, status: z.nativeEnum(ActiveStatus) });
export const idSchema = z.object({ id });
export const moveSchema = z.object({
  kind: z.enum(["attribute", "option"]),
  id,
  direction: z.enum(["up", "down"]),
});
export const reorderSchema = z.object({
  kind: z.enum(["attribute", "option"]),
  parentId: id,
  orderedIds: z
    .array(id)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length),
});

// Collections -----------------------------------------------------------------

export const listCollectionsSchema = z.object({
  ...pageParams,
  status: z.enum(["all", "draft", "active", "archived"]),
});

export const collectionFormSchema = z.object({
  name: nameOf("o nome da coleção", 2, 80),
  description: optionalText(600),
  launchDate: emptyToUndefined(
    z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida."),
  ),
});

export const updateCollectionSchema = collectionFormSchema.extend({ id });

export const setCollectionStatusSchema = z.object({
  id,
  status: z.enum(["draft", "active", "archived"]),
});

/** Collection fields plus the products to put in / take out, saved in one request. */
export const saveCollectionSchema = updateCollectionSchema.extend({
  addProductIds: z.array(id).max(100),
  removeProductIds: z.array(id).max(100),
});

export const assignProductsSchema = z.object({
  collectionId: id,
  productIds: z.array(id).min(1).max(50),
  mode: z.enum(["add", "remove"]),
});

export const searchProductsSchema = z.object({ search: z.string().trim().max(80).optional() });

// Products ------------------------------------------------------------------

export const listProductsSchema = z.object({
  ...pageParams,
  status: z.enum(["all", "draft", "active", "archived"]),
  categoryId: id.optional(),
  collectionId: id.optional(),
  offer: z.nativeEnum(Offer).optional(),
});

export const productFormSchema = z.object({
  name: nameOf("o nome do produto", 2, 120),
  categoryId: id,
  collectionId: id.nullable().optional(),
  offer: z.nativeEnum(Offer),
  description: optionalText(2000),
  customizationNotes: optionalText(1000),
  /** The orders of this product follow the art approval flow (briefing, creation, approval). */
  requiresArtApproval: z.boolean().optional(),
  /** Attributes that tell the variations apart (required ones are always added). */
  attributeIds: z.array(id).max(20),
});

/** `attributeIds` is left out when the set is locked (the product already has variations). */
export const updateProductSchema = productFormSchema
  .omit({ attributeIds: true })
  .extend({ id, attributeIds: z.array(id).max(20).optional() });

export const categoryAttributesSchema = z.object({ categoryId: id });

export const setProductStatusSchema = z.object({
  id,
  status: z.enum(["draft", "active", "archived"]),
});

// Variations ----------------------------------------------------------------

export const listVariantsSchema = z.object({
  ...pageParams,
  status: z.nativeEnum(ActiveStatus).or(z.literal(ALL)),
  supply: z.nativeEnum(Supply).or(z.literal(ALL)),
  productId: id.optional(),
});

export const saveVariantSchema = z
  .object({
    id: id.nullable().optional(),
    productId: id,
    sku: z.string().trim().regex(SKU_PATTERN, SKU_MESSAGE),
    optionIds: z.array(id).max(10),
    priceCents: z
      .number({ invalid_type_error: "Indique um preço válido, por exemplo 12,50." })
      .int()
      .min(0, "O preço não pode ser negativo."),
    supply: z.nativeEnum(Supply),
    leadTimeDays: z
      .number({ invalid_type_error: "Indique um número de dias úteis." })
      .int("Indique um número inteiro de dias.")
      .min(1, "Indique pelo menos 1 dia útil.")
      .nullable(),
    status: z.nativeEnum(ActiveStatus),
    /** Only sent by someone allowed to change costs; `undefined` leaves the cost as it is. */
    costCents: z
      .number({ invalid_type_error: "Indique um custo válido, por exemplo 4,50." })
      .int()
      .min(0, "O custo não pode ser negativo.")
      .nullable()
      .optional(),
    version: z.number().int().min(1).nullable().optional(),
  })
  .refine(
    (v) =>
      v.supply !== Supply.MadeToOrder ||
      v.status !== ActiveStatus.Active ||
      v.leadTimeDays !== null,
    {
      message: "Indique o prazo estimado em dias úteis.",
      path: ["leadTimeDays"],
    },
  );

/**
 * A product with everything edited on its page, saved in one request: the images (only when
 * they changed) and the variations to remove, to inactivate / reactivate and to create.
 */
export const saveProductSchema = updateProductSchema.extend({
  gallery: saveGallerySchema.shape.items.optional(),
  variants: z
    .object({
      removeIds: z.array(id).max(50),
      statuses: z.array(z.object({ id, status: z.nativeEnum(ActiveStatus) })).max(50),
      added: z.array(saveVariantSchema).max(20),
    })
    .optional(),
});

export const setVariantStatusSchema = z.object({ id, status: z.nativeEnum(ActiveStatus) });

export const cloneProductSchema = z.object({
  id,
  name: nameOf("o nome do produto", 2, 120),
  copyGallery: z.boolean(),
  copyVariants: z.boolean(),
  /** Added to the end of every copied SKU (a SKU is unique). */
  skuSuffix: z
    .string()
    .trim()
    .max(20, "Use no máximo 20 caracteres.")
    .regex(/^[A-Za-z0-9._-]*$/, "Use só letras, números, ponto, hífen ou _."),
});
