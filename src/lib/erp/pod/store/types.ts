export const PodStoreState = {
  Creating: "creating",
  CreateUnknown: "create_unknown",
  CreateFailed: "create_failed",
  Draft: "draft",
  Publishing: "publishing",
  Active: "active",
  PublishFailed: "publish_failed",
  Disconnected: "disconnected",
  Deleting: "deleting",
  Deleted: "deleted",
} as const;
export type PodStoreState = (typeof PodStoreState)[keyof typeof PodStoreState];

export const PodStoreOp = {
  Create: "create",
  Publish: "publish",
  Update: "update",
  Disconnect: "disconnect",
  Delete: "delete",
} as const;
export type PodStoreOp = (typeof PodStoreOp)[keyof typeof PodStoreOp];

export const PodStoreVariantConnection = {
  Pending: "pending",
  Created: "created",
  Connected: "connected",
  NotConnected: "not_connected",
  Ignored: "ignored",
  Unknown: "unknown",
} as const;
export type PodStoreVariantConnection =
  (typeof PodStoreVariantConnection)[keyof typeof PodStoreVariantConnection];

export const PodStoreEventAction = {
  Create: "create",
  Link: "link",
  Refresh: "refresh",
  Reconcile: "reconcile",
  Webhook: "webhook",
  Publish: "publish",
  Update: "update",
  Disconnect: "disconnect",
  Delete: "delete",
  Override: "override",
  AckImage: "ack_image",
} as const;
export type PodStoreEventAction = (typeof PodStoreEventAction)[keyof typeof PodStoreEventAction];

export const PodStoreOutcome = {
  Ok: "ok",
  Failed: "failed",
  Unknown: "unknown",
} as const;
export type PodStoreOutcome = (typeof PodStoreOutcome)[keyof typeof PodStoreOutcome];

export const GELATO_PUBLISH_VISIBLE = false;
export const GELATO_STORE_FILE_URL_SECONDS = 24 * 3600;
export const GELATO_STORE_THUMB_URL_SECONDS = 300;
export const STORE_DELETE_POLL_ATTEMPTS = 3;
export const STORE_DELETE_POLL_INTERVAL_MS = 1500;
export const STORE_PROVIDER_CODE = "gelato";
export const STORE_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
export const STORE_REASON_MIN = 3;
export const STORE_REASON_MAX = 300;
export const STORE_MAPPING_MAX = 100;
