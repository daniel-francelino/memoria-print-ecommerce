import { z } from "zod";
import {
  POD_EXCEPTION_ORDER_MAX,
  POD_EXCEPTION_TEXT_MAX,
  POD_EXCEPTION_TEXT_MIN,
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
