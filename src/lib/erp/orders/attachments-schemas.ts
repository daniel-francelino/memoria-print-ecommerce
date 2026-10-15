import { z } from "zod";

import {
  MAX_DOCUMENT_BYTES,
  MAX_FILES_PER_UPLOAD,
  MEDIA_MIME_TYPES,
  maxBytesFor,
} from "@/lib/shared/media/limits";

const id = z.string().uuid();

export const orderRefSchema = z.object({ orderId: id });

export const createOrderUploadsSchema = z.object({
  orderId: id,
  /** The line the files belong to; `null` for the order as a whole. */
  itemId: id.nullable(),
  /** Reference files (up to 5 per order) or a version of the art of a line (one file). */
  purpose: z.enum(["reference", "art"]).optional(),
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        mime: z.enum(MEDIA_MIME_TYPES, {
          errorMap: () => ({ message: "Formato não aceite. Use JPEG, PNG, WebP ou PDF." }),
        }),
        size: z.number().int().min(1).max(MAX_DOCUMENT_BYTES, "O arquivo excede o limite."),
      }),
    )
    .min(1)
    .max(MAX_FILES_PER_UPLOAD, `No máximo ${MAX_FILES_PER_UPLOAD} arquivos de cada vez.`)
    .refine((files) => files.every((file) => file.size <= maxBytesFor(file.mime)), {
      message: "Um dos arquivos excede o limite de tamanho.",
    }),
});

export const confirmOrderUploadSchema = z.object({
  sessionId: id,
  purpose: z.enum(["reference", "art"]).optional(),
  title: z.string().trim().max(120).optional(),
  note: z.string().trim().max(300).optional(),
});

export const orderUploadSessionSchema = z.object({ sessionId: id });

export const updateOrderAttachmentSchema = z.object({
  id,
  title: z.string().trim().min(1, "Indique um título.").max(120, "Use no máximo 120 caracteres."),
  note: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

export const removeOrderAttachmentSchema = z.object({
  id,
  reason: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

export const orderAttachmentLinkSchema = z.object({ id });

export const addOrderReferenceLinkSchema = z.object({
  orderId: id,
  title: z.string().trim().min(1, "Indique um título.").max(120, "Use no máximo 120 caracteres."),
  url: z
    .string()
    .trim()
    .max(500, "Use no máximo 500 caracteres.")
    .regex(/^https?:\/\/\S+$/i, "Indique um endereço que comece com http:// ou https://."),
  note: z.string().trim().max(300, "Use no máximo 300 caracteres.").optional(),
});

export const removeOrderReferenceLinkSchema = z.object({ id });
