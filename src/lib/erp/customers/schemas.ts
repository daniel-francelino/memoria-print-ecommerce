import { z } from "zod";
import { CustomerStatus } from "@/lib/erp/customers/types";
import { ALL } from "@/lib/shared/enums";
import { isPlausiblePhone } from "@/lib/shared/phone";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();

const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    schema.optional(),
  );

const text = (max: number) => z.string().trim().max(max, `Use no máximo ${max} caracteres.`);

export const customerFormSchema = z.object({
  name: z.string().trim().min(1, "Indique o nome.").max(120, "Use no máximo 120 caracteres."),
  email: optional(z.string().trim().email("Email inválido.").max(254)),
  /** International format (`+351912345678`); the country selector builds it. */
  phone: optional(
    z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()./-]{6,25}$/, "Celular inválido. Confira o número e o país.")
      .refine(isPlausiblePhone, "Esse número não existe no país escolhido. Confira os dígitos."),
  ),
  /** ISO code of the phone's country (`PT`, `BR`). */
  phoneCountry: optional(
    z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/),
  ),
  /** Instagram handle without the `@`. */
  instagram: optional(
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._]{1,30}$/, "Instagram inválido. Use só letras, números, ponto e _."),
  ),
  /** Birthday as `aaaa-mm-dd`; not in the future, not before 1900. */
  birthDate: optional(
    z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de aniversário inválida.")
      .refine(
        (value) => value >= "1900-01-01" && value <= new Date().toISOString().slice(0, 10),
        "Escolha uma data de aniversário que já tenha passado.",
      ),
  ),
  addressRecipient: optional(text(120)),
  addressLine1: optional(text(160)),
  addressLine2: optional(text(160)),
  postalCode: optional(text(20)),
  city: optional(text(80)),
  country: optional(text(60)),
  sourceId: id.nullable().optional(),
  sourceRef: optional(text(120)),
  notes: optional(text(2000)),
});

export const createCustomerSchema = customerFormSchema.extend({
  /** Why a customer is created next to someone with the same email or phone. */
  duplicateReason: optional(text(300)),
});

export const updateCustomerSchema = customerFormSchema.extend({ id });

export const listCustomersSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.nativeEnum(CustomerStatus).or(z.literal(ALL)),
  sourceId: id.optional(),
});

export const findMatchesSchema = z.object({
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(25).optional(),
  excludeId: id.optional(),
});

export const customerIdSchema = z.object({ id });
export const setCustomerStatusSchema = z.object({ id, status: z.nativeEnum(CustomerStatus) });
export const searchCustomersSchema = z.object({ search: z.string().trim().max(80).optional() });

export const customerOrdersSchema = z.object({
  customerId: id,
  page: pageField,
  pageSize: pageSizeField(20),
});
