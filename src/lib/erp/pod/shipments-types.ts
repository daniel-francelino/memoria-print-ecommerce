import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const PodShipmentSource = {
  Manual: "manual",
  Webhook: "webhook",
} as const;
export type PodShipmentSource = ValueOf<typeof PodShipmentSource>;

export const POD_CARRIER_MAX = 80;
export const POD_TRACKING_CODE_MAX = 120;
export const POD_TRACKING_URL_MAX = 500;
export const POD_SHIPMENT_ITEMS_MAX = 50;
export const POD_QUANTITY_MAX = 999999;

export const podShipmentRecordSchema = z.object({
  shipment_id: z.string().uuid(),
  fulfillment_id: z.string().uuid().nullable(),
  state: z.string().min(1),
  version: z.number().int().positive(),
  replay: z.boolean(),
});
export type PodShipmentRecord = z.infer<typeof podShipmentRecordSchema>;

export type PodShipmentView = {
  shipmentId: string;
  fulfillmentId: string | null;
  version: number;
  replay: boolean;
};

export const podShipmentViewOf = (record: PodShipmentRecord): PodShipmentView => ({
  shipmentId: record.shipment_id,
  fulfillmentId: record.fulfillment_id,
  version: record.version,
  replay: record.replay,
});
