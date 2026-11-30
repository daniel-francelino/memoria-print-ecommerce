import { z } from "zod";
import {
  POD_CARRIER_MAX,
  POD_QUANTITY_MAX,
  POD_SHIPMENT_ITEMS_MAX,
  POD_TRACKING_CODE_MAX,
  POD_TRACKING_URL_MAX,
} from "./shipments-types";

const HTTPS_PROTOCOL = "https:";
const UNSAFE_URL_CHARS = /[\s"<>\\]/;
const CONTROL_MAX = 0x1f;
const CONTROL_DEL = 0x7f;

const hasControlChar = (value: string) =>
  Array.from(value).some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= CONTROL_MAX || code === CONTROL_DEL;
  });

export const isSafeTrackingUrl = (value: string) => {
  if (value.length > POD_TRACKING_URL_MAX || UNSAFE_URL_CHARS.test(value) || hasControlChar(value))
    return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === HTTPS_PROTOCOL &&
      url.username === "" &&
      url.password === "" &&
      url.hostname.includes(".") &&
      !url.hostname.endsWith(".")
    );
  } catch {
    return false;
  }
};

const emptyToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? null : value;

export const podShipmentItemSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(POD_QUANTITY_MAX),
});

export const podShipmentInput = z.object({
  podOrderId: z.string().uuid(),
  version: z.number().int().positive(),
  carrier: z.string().trim().min(1).max(POD_CARRIER_MAX),
  trackingCode: z.string().trim().min(1).max(POD_TRACKING_CODE_MAX),
  trackingUrl: z.preprocess(emptyToNull, z.string().trim().refine(isSafeTrackingUrl).nullable()),
  items: z
    .array(podShipmentItemSchema)
    .min(1)
    .max(POD_SHIPMENT_ITEMS_MAX)
    .refine((items) => new Set(items.map((item) => item.itemId)).size === items.length)
    .nullable(),
});
export type PodShipmentInput = z.infer<typeof podShipmentInput>;
