import { z } from "zod";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NO_ORIGIN = "";

export const clientEventsReportSchema = z.object({
  enabled: z.boolean(),
  events_since: z.string().regex(DATE_PATTERN).nullable(),
  rule_versions: z.array(z.number().int().min(0)),
  rows: z.array(
    z.object({
      day: z.string().regex(DATE_PATTERN),
      event: z.nativeEnum(ClientEvent),
      origin: z.union([z.literal(NO_ORIGIN), z.nativeEnum(ClientEventOrigin)]),
      product_id: z.string().uuid().nullable(),
      collection_id: z.string().uuid().nullable(),
      total: z.number().int().min(0),
    }),
  ),
});

export type ClientEventsReport = z.infer<typeof clientEventsReportSchema>;
export type ClientEventsRow = ClientEventsReport["rows"][number];
