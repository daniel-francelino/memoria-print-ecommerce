import { z } from "zod";
import {
  POD_EXCEPTION_COST_CENTS_MAX,
  POD_EXCEPTION_COST_CURRENCY_LENGTH,
  POD_EXCEPTION_COST_KEY_MAX,
  POD_EXCEPTION_COST_KEY_MIN,
  POD_EXCEPTION_ORDER_MAX,
  POD_EXCEPTION_TEXT_MAX,
  POD_EXCEPTION_TEXT_MIN,
  PodExceptionCostBearer,
  PodExceptionCostKind,
  PodExceptionOpenKind,
} from "./exceptions-types";
import { isSafeTrackingUrl } from "./shipments-schemas";

const emptyToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

const text = z.string().trim().min(POD_EXCEPTION_TEXT_MIN).max(POD_EXCEPTION_TEXT_MAX);

export const podExceptionOpenInput = z.object({
  orderNumber: z.string().trim().min(1).max(POD_EXCEPTION_ORDER_MAX),
  kind: z.nativeEnum(PodExceptionOpenKind),
  reason: text,
  trackingUrl: z.preprocess(emptyToNull, z.string().trim().refine(isSafeTrackingUrl).nullable()),
});
export type PodExceptionOpenInput = z.infer<typeof podExceptionOpenInput>;

export const podExceptionTextInput = z.object({
  exceptionId: z.string().uuid(),
  version: z.number().int().positive(),
  text,
});
export type PodExceptionTextInput = z.infer<typeof podExceptionTextInput>;

export const podExceptionCostInput = z.object({
  exceptionId: z.string().uuid(),
  version: z.number().int().positive().nullable(),
  requestKey: z.string().trim().min(POD_EXCEPTION_COST_KEY_MIN).max(POD_EXCEPTION_COST_KEY_MAX),
  costKind: z.nativeEnum(PodExceptionCostKind),
  bearer: z.nativeEnum(PodExceptionCostBearer),
  amountCents: z.number().int().min(0).max(POD_EXCEPTION_COST_CENTS_MAX),
  currency: z
    .string()
    .trim()
    .length(POD_EXCEPTION_COST_CURRENCY_LENGTH)
    .transform((value) => value.toUpperCase()),
  note: text,
});
export type PodExceptionCostInput = z.infer<typeof podExceptionCostInput>;

export const podExceptionReprintCostInput = z.object({
  exceptionId: z.string().uuid(),
  version: z.number().int().positive().nullable(),
  requestKey: z.string().trim().min(POD_EXCEPTION_COST_KEY_MIN).max(POD_EXCEPTION_COST_KEY_MAX),
  reprintPodOrderId: z.string().uuid(),
  note: text,
});
export type PodExceptionReprintCostInput = z.infer<typeof podExceptionReprintCostInput>;

export const podExceptionReprintsInput = z.object({
  exceptionId: z.string().uuid(),
});
