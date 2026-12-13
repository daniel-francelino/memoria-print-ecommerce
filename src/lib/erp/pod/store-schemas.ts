import { z } from "zod";
import {
  STORE_ID_PATTERN,
  STORE_MAPPING_MAX,
  STORE_REASON_MAX,
  STORE_REASON_MIN,
} from "@/lib/erp/pod/store/types";

const uuid = z.string().uuid();
const remoteId = z.string().regex(STORE_ID_PATTERN);
const version = z.number().int().min(1);
const reason = z.string().trim().min(STORE_REASON_MIN).max(STORE_REASON_MAX);

const mappingEntry = z.object({ variantId: uuid, templateVariantId: remoteId });
export type StoreMappingEntry = z.infer<typeof mappingEntry>;

const mapping = z
  .array(mappingEntry)
  .min(1)
  .max(STORE_MAPPING_MAX)
  .refine(
    (items) =>
      new Set(items.map((item) => item.variantId)).size === items.length &&
      new Set(items.map((item) => item.templateVariantId)).size === items.length,
    { message: "duplicate mapping" },
  );

export const storeTemplateInput = z.object({ templateId: remoteId });
export type StoreTemplateInput = z.infer<typeof storeTemplateInput>;

export const storeImageCandidatesInput = z.object({
  productId: uuid,
  templateId: remoteId,
  templateVariantId: remoteId,
});
export type StoreImageCandidatesInput = z.infer<typeof storeImageCandidatesInput>;

export const storeCreateInput = z.object({
  productId: uuid,
  templateId: remoteId,
  mapping,
  imageVersionId: uuid,
});
export type StoreCreateInput = z.infer<typeof storeCreateInput>;

export const storePrecheckInput = storeCreateInput;
export type StorePrecheckRequest = StoreCreateInput;

export const storeProductRefInput = z.object({ productId: uuid });
export type StoreProductRefInput = z.infer<typeof storeProductRefInput>;

export const storeRefInput = z.object({ id: uuid });
export type StoreRefInput = z.infer<typeof storeRefInput>;

export const storeReconcileInput = z.object({ id: uuid, reason: reason.nullish() });
export type StoreReconcileInput = z.infer<typeof storeReconcileInput>;

export const storeVersionInput = z.object({ id: uuid, version });
export type StoreVersionInput = z.infer<typeof storeVersionInput>;

export const storeReasonInput = z.object({ id: uuid, version, reason: reason.nullish() });
export type StoreReasonInput = z.infer<typeof storeReasonInput>;

export const storeAckImageInput = z.object({
  id: uuid,
  version,
  imageVersionId: uuid,
  reason,
});
export type StoreAckImageInput = z.infer<typeof storeAckImageInput>;
