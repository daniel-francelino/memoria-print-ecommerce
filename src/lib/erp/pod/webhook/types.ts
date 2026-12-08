import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { ServiceRpcArgs, ServiceRpcName } from "@/lib/shared/supabase/service.server";

export const POD_WEBHOOK_PROVIDER = "gelato";
export const POD_WEBHOOK_SECRET_HEADER = "x-gelato-webhook-secret";
export const POD_WEBHOOK_DEFAULT_CARRIER = "unknown";
export const POD_WEBHOOK_INVALID_TYPE = "invalid_shape";

export const PodWebhookEnv = {
  Secret: "GELATO_WEBHOOK_SECRET",
  AppEnv: "APP_ENV",
  StoreId: "GELATO_STORE_ID",
} as const;

export const PodStoreEventType = {
  Created: "store_product_created",
  Updated: "store_product_updated",
  Deleted: "store_product_deleted",
} as const;
export type PodStoreEventType = ValueOf<typeof PodStoreEventType>;

export const POD_STORE_EVENT_PREFIX = "store_product_";
export const POD_STORE_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export const PodWebhookOutcome = {
  Processed: "processed",
  AlreadyHandled: "already_handled",
  ProcessingFailed: "processing_failed",
  Unauthorized: "unauthorized",
  PayloadRejected: "payload_rejected",
  TooLarge: "too_large",
  InboxFailed: "inbox_failed",
  ConfigInvalid: "config_invalid",
} as const;
export type PodWebhookOutcome = ValueOf<typeof PodWebhookOutcome>;

export const PodWebhookStatus = {
  Ok: 200,
  BadRequest: 400,
  Unauthorized: 401,
  TooLarge: 413,
  ServerError: 500,
} as const;

export const PodEventState = {
  Received: "received",
  Processing: "processing",
  Processed: "processed",
  Ignored: "ignored",
  Failed: "failed",
} as const;
export type PodEventState = ValueOf<typeof PodEventState>;

export type PodWebhookResult = { status: number; outcome: PodWebhookOutcome };

export type PodWebhookRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type PodWebhookRequest = { rawBody: string; headers: Headers };

export type PodWebhookVerifier = {
  verify: (request: PodWebhookRequest) => Promise<boolean>;
};

const trackingSchema = z.object({
  carrier: z.string().trim().min(1).max(80),
  code: z.string().trim().min(1).max(120),
  url: z.string().trim().min(1).max(500).optional(),
});

export const normalizedPodEventSchema = z.object({
  eventId: z.string().min(1).max(200),
  type: z.string().min(1).max(200),
  livemode: z.boolean(),
  orderReference: z.string().trim().min(1).max(64).optional(),
  externalId: z.string().trim().min(1).max(200).optional(),
  status: z.string().trim().min(1).max(60).optional(),
  tracking: trackingSchema.optional(),
  occurredAt: z.string().trim().min(1).max(40).optional(),
  storeProductId: z.string().regex(POD_STORE_ID_PATTERN).optional(),
  storeId: z.string().regex(POD_STORE_ID_PATTERN).optional(),
  envUnverified: z.boolean().optional(),
});

export type NormalizedPodEvent = z.infer<typeof normalizedPodEventSchema>;

export const POD_CONFIRM_INLINE_TIMEOUT_MS = 2500;

export const PodConfirmOutcome = {
  NotRequired: "not_required",
  Confirmed: "confirmed",
  Fresh: "fresh",
  NoOrder: "no_order",
  NotConfigured: "not_configured",
  Mismatch: "mismatch",
  StoreObserved: "store_observed",
  StoreNoProduct: "store_no_product",
  UnknownStatus: "unknown_status",
  TimedOut: "timed_out",
  Failed: "failed",
} as const;
export type PodConfirmOutcome = ValueOf<typeof PodConfirmOutcome>;

export type PodProviderResolver = () => PodProvider | null;
