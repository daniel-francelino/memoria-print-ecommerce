import { z } from "zod";

import { SUPPORTED_LANGUAGES, TEMPLATE_VARIABLES, type SettingKey } from "./types";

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
});

export const revertSchema = z.object({
  releaseId: z.string().uuid(),
  note: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

export const listReleasesSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(20),
});
