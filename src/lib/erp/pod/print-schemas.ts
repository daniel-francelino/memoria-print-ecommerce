import { z } from "zod";
import { PrintManualReject } from "./print-types";

const uuid = z.string().uuid();

export const registerPrintFileInput = z
  .object({
    linkId: uuid,
    mediaVersionId: uuid.nullable(),
    orderAttachmentId: uuid.nullable(),
  })
  .refine((value) => (value.mediaVersionId === null) !== (value.orderAttachmentId === null), {
    path: ["mediaVersionId"],
  });
export type RegisterPrintFileInput = z.infer<typeof registerPrintFileInput>;

export const completePrintFileInput = z.object({
  id: uuid,
  version: z.number().int().min(1),
});
export type CompletePrintFileInput = z.infer<typeof completePrintFileInput>;

export const rejectPrintFileInput = z.object({
  id: uuid,
  reason: z.nativeEnum(PrintManualReject),
  version: z.number().int().min(1),
});

export const printFileIdInput = z.object({ id: uuid });

export const listPrintFilesInput = z.object({ linkId: uuid });
