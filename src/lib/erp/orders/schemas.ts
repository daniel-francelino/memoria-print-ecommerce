import { z } from "zod";
import { orderFocusSchema } from "@/lib/erp/dashboard/focus";
import {
  Channel,
  Priority,
  DeliveryMethod,
  PaymentTerms,
  TaskStatus,
} from "@/lib/erp/orders/types";
import { sortParams } from "@/lib/shared/list-sort";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .optional()
    .transform((value) => value || undefined);

export const listOrdersSchema = z.object({
  ...sortParams,
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["open", "draft", "completed", "cancelled", "all"]),
  responsibleId: id.optional(),
  channel: z.nativeEnum(Channel).optional(),
  priority: z.nativeEnum(Priority).optional(),
  dueFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dueTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  blockedOnly: z.boolean().optional(),
  focus: orderFocusSchema.optional(),
});

export const orderLineSchema = z.object({
  variantId: id,
  quantity: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .int("A quantidade precisa ser um número inteiro.")
    .min(1, "A quantidade mínima é 1.")
    .max(9999),
  unitPriceCents: z
    .number({ invalid_type_error: "Indique um preço válido." })
    .int()
    .min(0, "O preço não pode ser negativo.")
    .optional(),
  discountCents: z
    .number({ invalid_type_error: "Indique um desconto válido." })
    .int()
    .min(0, "O desconto não pode ser negativo.")
    .optional(),
  briefing: optionalText(2000),
  personalization: optionalText(1000),
});

const header = {
  customerId: id.nullable(),
  channel: z.nativeEnum(Channel),
  dueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.")
    .nullable(),
  responsibleId: id.nullable(),
  priority: z.nativeEnum(Priority),
  notes: optionalText(2000),
  deliveryMethod: z.nativeEnum(DeliveryMethod),
  depositCents: z
    .number({ invalid_type_error: "Indique um valor válido." })
    .int()
    .min(0, "O sinal não pode ser negativo."),
  paymentTerms: z.nativeEnum(PaymentTerms).nullable(),
};

export const createOrderSchema = z.object({
  ...header,
  items: z.array(orderLineSchema).max(50, "No máximo 50 linhas."),
});

export const updateOrderSchema = z.object({
  ...header,
  id,
  version: z.number().int().min(1),
  items: z.array(orderLineSchema).max(50).optional(),
  reason: optionalText(300),
});

export const orderIdSchema = z.object({ id });
export const confirmOrderSchema = z.object({ id, version: z.number().int().min(1).optional() });

export const cancelOrderSchema = z.object({
  id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
  version: z.number().int().min(1).optional(),
});

export const addOrderItemSchema = orderLineSchema.extend({
  orderId: id,
  version: z.number().int().min(1),
  reason: optionalText(200),
});

export const refreshOrderItemSchema = z.object({
  itemId: id,
  version: z.number().int().min(1),
  reason: optionalText(200),
});

export const advanceItemSchema = z.object({
  itemId: id,
  action: z.enum([
    "start_creation",
    "request_approval",
    "approve",
    "reject",
    "complete_production",
  ]),
  note: optionalText(200),
});

export const prepareItemSchema = z.object({
  itemId: id,
  quantity: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .int()
    .min(1, "A quantidade mínima é 1."),
});

export const blockOrderSchema = z.object({
  id,
  reason: z.string().trim().max(300).nullable(),
});

export const fulfillSchema = z.object({
  orderId: id,
  method: z.nativeEnum(DeliveryMethod),
  tracking: optionalText(120),
  items: z
    .array(
      z.object({
        itemId: id,
        quantity: z.number().int().min(1),
      }),
    )
    .min(1, "Escolha pelo menos um artigo."),
  idempotencyKey: z.string().min(8).max(80),
});

export const receiptSchema = z.object({ fulfillmentId: id });

export const addTaskSchema = z.object({
  orderId: id,
  itemId: id.nullable(),
  title: z.string().trim().min(1, "Indique a tarefa.").max(160, "Use no máximo 160 caracteres."),
  assigneeId: id.nullable(),
  dueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});

export const taskStatusSchema = z.object({
  taskId: id,
  status: z.nativeEnum(TaskStatus),
});

export const searchVariantsSchema = z.object({ search: z.string().trim().max(80).optional() });
