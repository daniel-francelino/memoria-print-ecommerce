import { z } from "zod";
import { expenseFocusSchema } from "@/lib/erp/dashboard/focus";
import { ExpenseNature, CostComponent, ExpenseStatus, Settlement } from "@/lib/erp/costs/types";
import { PaymentMethod } from "@/lib/erp/payments/types";
import { ALL } from "@/lib/shared/enums";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");
const nature = z.nativeEnum(ExpenseNature);
const component = z.nativeEnum(CostComponent);
const method = z.nativeEnum(PaymentMethod);
const cents = (message: string) =>
  z.number({ invalid_type_error: message, required_error: message }).int(message).min(1, message);

export const listExpensesSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.nativeEnum(ExpenseStatus).or(z.literal(ALL)),
  nature: nature.optional(),
  categoryId: id.optional(),
  settlement: z.nativeEnum(Settlement).optional(),
  from: date.optional(),
  to: date.optional(),
  focus: expenseFocusSchema.optional(),
});

export const expenseIdSchema = z.object({ id });

export const allocationSchema = z.object({
  amountCents: cents("Indique um valor superior a zero."),
  nature,
  component: component.optional(),
  orderId: id.optional(),
  orderItemId: id.optional(),
  saleId: id.optional(),
  fairId: id.optional(),
  targetLabel: z.string().trim().max(120, "Use no máximo 120 caracteres.").optional(),
});

export const installmentSchema = z.object({
  id: id.optional(),
  amountCents: cents("Indique um valor superior a zero."),
  dueOn: date,
});

export const saveExpenseSchema = z.object({
  id: id.optional(),
  description: z
    .string()
    .trim()
    .min(2, "Descreva a despesa.")
    .max(200, "Use no máximo 200 caracteres."),
  nature,
  categoryId: id.nullable(),
  amountCents: cents("Indique um valor superior a zero."),
  occurredOn: date,
  dueOn: date.nullable(),
  supplier: z.string().trim().max(120, "Use no máximo 120 caracteres.").optional(),
  supplierId: id.nullable(),
  reference: z.string().trim().max(120, "Use no máximo 120 caracteres.").optional(),
  allocations: z.array(allocationSchema).max(20),
  installments: z.array(installmentSchema).max(36),
  confirm: z.boolean(),
});

export const voidExpenseSchema = z.object({
  id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
});

export const payExpenseSchema = z.object({
  id,
  kind: z.enum(["payment", "refund"]),
  amountCents: cents("Indique um valor superior a zero."),
  method,
  date: date.optional(),
  reason: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
  idempotencyKey: z.string().min(8).max(80),
  installmentId: id.optional(),
});

export const duplicatesSchema = z.object({
  supplier: z.string().trim().max(120),
  reference: z.string().trim().max(120),
  excludeId: id.optional(),
});

export const listOrderCostsSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
});

export const listSaleMarginsSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
});

export const orderCostsSchema = z.object({ orderId: id });
export const searchOrdersSchema = z.object({ search: z.string().trim().max(80).optional() });

export const costEntrySchema = z.object({
  orderItemId: id,
  component,
  amountCents: z
    .number({ invalid_type_error: "Indique um valor válido." })
    .int()
    .min(0, "O valor não pode ser negativo."),
  note: z.string().trim().max(200, "Use no máximo 200 caracteres.").optional(),
});

export const entryAmountSchema = z.object({
  entryId: id,
  amountCents: z
    .number({ invalid_type_error: "Indique um valor válido." })
    .int()
    .min(0, "O valor não pode ser negativo."),
});

export const closeCostSchema = z.object({ orderItemId: id });

export const consumeSchema = z.object({
  orderItemId: id,
  stockItemId: id,
  quantity: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .positive("A quantidade precisa ser superior a zero."),
  idempotencyKey: z.string().min(8).max(80),
});

export const stockCostSchema = z.object({
  itemId: id,
  costCents: z.number().int().min(0).nullable(),
});

export const refreshSaleSchema = z.object({
  saleId: id,
  reason: z.string().trim().min(1, "Indique o motivo.").max(300, "Use no máximo 300 caracteres."),
});
