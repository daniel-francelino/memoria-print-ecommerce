import { z } from "zod";

import { fairFocusSchema } from "@/lib/erp/dashboard/focus";
import { FairKind, FairStatus } from "@/lib/erp/fairs/types";
import { sortParams } from "@/lib/shared/list-sort";
import { pageField, pageSizeField } from "@/lib/shared/pagination";

const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use uma data válida.");
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .optional()
    .transform((value) => value || undefined);

export const listFairsSchema = z.object({
  page: pageField,
  pageSize: pageSizeField(),
  search: z.string().trim().max(80).optional(),
  status: z.enum(["active", "held", "closed", "all"]),
  includeArchived: z.boolean().optional(),
  focus: fairFocusSchema.optional(),
  kind: z.nativeEnum(FairKind).optional(),
  ...sortParams,
});

export const fairIdSchema = z.object({ id });
export const fairOptionsSchema = z.object({ search: z.string().trim().max(80).optional() });

export const saveFairSchema = z
  .object({
    id: id.optional(),
    version: z.number().int().min(1).optional(),
    name: z.string().trim().min(2, "Indique o nome.").max(160, "Use no máximo 160 caracteres."),
    edition: text(80),
    series: text(120),
    kind: z.nativeEnum(FairKind),
    organizer: text(160),
    contact: text(200),
    signupUrl: text(400),
    venueName: text(160),
    address: text(300),
    startsOn: date.nullable(),
    endsOn: date.nullable(),
    applicationDue: date.nullable(),
    setupOn: date.nullable(),
    teardownOn: date.nullable(),
    responsibleId: id.nullable(),
    standSize: text(120),
    power: text(120),
    accessNotes: text(1000),
    rules: text(2000),
    notes: text(2000),
    finalNotes: text(2000),
  })
  .refine((value) => !value.startsOn || !value.endsOn || value.endsOn >= value.startsOn, {
    message: "O fim não pode ser anterior ao início.",
    path: ["endsOn"],
  });

export const setStatusSchema = z.object({
  id,
  status: z.enum([
    FairStatus.Applied,
    FairStatus.Confirmed,
    FairStatus.Held,
    FairStatus.Cancelled,
    FairStatus.Rejected,
  ]),
  reason: z.string().trim().max(300).optional(),
  version: z.number().int().min(1).optional(),
});

export const duplicateSchema = z
  .object({
    id,
    edition: text(80),
    startsOn: date,
    endsOn: date,
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    message: "O fim não pode ser anterior ao início.",
    path: ["endsOn"],
  });

export const taskSchema = z.object({
  fairId: id,
  title: z.string().trim().min(1, "Indique a tarefa.").max(160, "Use no máximo 160 caracteres."),
  assigneeId: id.nullable(),
  dueDate: date.nullable(),
});
export const taskDoneSchema = z.object({ taskId: id, done: z.boolean() });
export const taskIdSchema = z.object({ taskId: id });

export const budgetSchema = z.object({
  fairId: id,
  id: id.optional(),
  category: z
    .string()
    .trim()
    .min(1, "Indique a categoria.")
    .max(80, "Use no máximo 80 caracteres."),
  description: text(200),
  amountCents: z
    .number({ invalid_type_error: "Indique um valor válido." })
    .int()
    .min(0, "O valor não pode ser negativo.")
    .nullable(),
});
export const budgetIdSchema = z.object({ id });

export const packingSchema = z.object({
  fairId: id,
  stockItemId: id,
  planned: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .positive("A quantidade precisa ser superior a zero."),
});
export const packingIdSchema = z.object({ packId: id });

export const reserveSchema = z.object({ fairId: id, idempotencyKey: z.string().min(8).max(80) });

export const carrySchema = z.object({
  fairId: id,
  items: z
    .array(
      z.object({
        itemId: id,
        quantity: z
          .number({ invalid_type_error: "Indique a quantidade." })
          .min(0, "Quantidade inválida."),
      }),
    )
    .min(1),
  idempotencyKey: z.string().min(8).max(80),
});

export const reinforceSchema = z.object({
  fairId: id,
  packId: id,
  quantity: z
    .number({ invalid_type_error: "Indique a quantidade." })
    .positive("A quantidade precisa ser superior a zero."),
  idempotencyKey: z.string().min(8).max(80),
});

export const returnSchema = z.object({
  fairId: id,
  items: z
    .array(
      z.object({
        itemId: id,
        returned: z.number().min(0),
        lost: z.number().min(0),
      }),
    )
    .min(1, "Indique pelo menos uma quantidade."),
  note: text(300),
  idempotencyKey: z.string().min(8).max(80),
});

export const stockSearchSchema = z.object({ search: z.string().trim().max(80).optional() });
export const orderFairSchema = z.object({ orderId: id, fairId: id.nullable() });
