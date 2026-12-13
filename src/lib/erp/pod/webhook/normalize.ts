import { z } from "zod";
import {
  POD_STORE_ID_PATTERN,
  POD_WEBHOOK_DEFAULT_CARRIER,
  POD_WEBHOOK_INVALID_TYPE,
  normalizedPodEventSchema,
  type NormalizedPodEvent,
} from "@/lib/erp/pod/webhook/types";

const text = z.string().optional().catch(undefined);

const fulfillmentSchema = z
  .object({
    trackingCode: text,
    trackingUrl: text,
    shipmentMethodName: text,
    carrier: text,
  })
  .passthrough();

const rawGelatoEventSchema = z
  .object({
    id: text,
    event: z.string().min(1),
    orderId: text,
    orderReferenceId: text,
    fulfillmentStatus: text,
    created: text,
    storeProductId: text,
    storeId: text,
    updatedAt: text,
    status: text,
    livemode: z.boolean().optional().catch(undefined),
    items: z
      .array(
        z
          .object({ fulfillments: z.array(fulfillmentSchema).optional().catch(undefined) })
          .passthrough(),
      )
      .optional()
      .catch(undefined),
  })
  .merge(fulfillmentSchema);

type RawGelatoEvent = z.infer<typeof rawGelatoEventSchema>;

const storeIdOf = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed !== undefined && POD_STORE_ID_PATTERN.test(trimmed) ? trimmed : undefined;
};

const MAX = { eventId: 200, type: 200, reference: 64, external: 200, status: 60, at: 40 } as const;
const MAX_TRACKING = { carrier: 80, code: 120, url: 500 } as const;

const encoder = new TextEncoder();

async function sha256Hex(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const clip = (value: string | undefined, max: number): string | undefined => {
  const trimmed = value?.trim().slice(0, max);
  return trimmed === "" ? undefined : trimmed;
};

function trackingOf(raw: RawGelatoEvent) {
  const nested = raw.items?.flatMap((item) => item.fulfillments ?? []) ?? [];
  const source = [raw, ...nested].find(
    (entry) => clip(entry.trackingCode, MAX_TRACKING.code) !== undefined,
  );
  if (source === undefined) return undefined;
  return {
    carrier:
      clip(source.carrier, MAX_TRACKING.carrier) ??
      clip(source.shipmentMethodName, MAX_TRACKING.carrier) ??
      POD_WEBHOOK_DEFAULT_CARRIER,
    code: clip(source.trackingCode, MAX_TRACKING.code) ?? "",
    url: clip(source.trackingUrl, MAX_TRACKING.url),
  };
}

async function eventIdOf(raw: RawGelatoEvent, tracking: { code: string } | undefined) {
  const given = clip(raw.id, MAX.eventId);
  if (given !== undefined) return given;
  const parts = [
    raw.event,
    raw.orderReferenceId,
    raw.orderId,
    raw.fulfillmentStatus,
    raw.created,
    tracking?.code,
    ...(raw.storeProductId === undefined ? [] : [raw.storeProductId, raw.updatedAt, raw.status]),
  ];
  return `h:${await sha256Hex(parts.map((part) => part ?? "").join("|"))}`;
}

async function invalidShapeEvent(
  rawBody: string,
  expectedLivemode: boolean,
): Promise<NormalizedPodEvent> {
  return {
    eventId: `h:${await sha256Hex(rawBody)}`,
    type: POD_WEBHOOK_INVALID_TYPE,
    livemode: expectedLivemode,
    envUnverified: true,
  };
}

export async function normalizeGelatoEvent(
  rawBody: string,
  expectedLivemode: boolean,
): Promise<NormalizedPodEvent | null> {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const raw = rawGelatoEventSchema.safeParse(json);
  if (!raw.success) return invalidShapeEvent(rawBody, expectedLivemode);
  const tracking = trackingOf(raw.data);
  const parsed = normalizedPodEventSchema.safeParse({
    eventId: await eventIdOf(raw.data, tracking),
    type: clip(raw.data.event, MAX.type),
    livemode: raw.data.livemode ?? expectedLivemode,
    orderReference: clip(raw.data.orderReferenceId, MAX.reference),
    externalId: clip(raw.data.orderId, MAX.external),
    status: clip(raw.data.fulfillmentStatus, MAX.status),
    tracking,
    occurredAt: clip(raw.data.created, MAX.at),
    storeProductId: storeIdOf(raw.data.storeProductId),
    storeId: storeIdOf(raw.data.storeId),
    ...(raw.data.livemode === undefined ? { envUnverified: true } : {}),
  });
  return parsed.success ? parsed.data : invalidShapeEvent(rawBody, expectedLivemode);
}
