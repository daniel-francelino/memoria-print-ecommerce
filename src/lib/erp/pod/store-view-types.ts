import type { NeedsUpdateResult } from "@/lib/erp/pod/store-needs-update";

export type StoreVariantView = {
  id: string;
  variantId: string;
  linkId: string | null;
  templateVariantId: string;
  expectedProductUid: string;
  productUid: string | null;
  gelatoVariantId: string | null;
  connectionStatus: string;
};

export type StoreEventView = {
  action: string;
  fromState: string | null;
  toState: string | null;
  outcome: string;
  code: string | null;
  reason: string | null;
  gelatoStatus: string | null;
  createdAt: string;
};

export type StoreProductView = {
  id: string;
  productId: string;
  templateId: string;
  state: string;
  op: string | null;
  opLeaseExpiresAt: string | null;
  gelatoProductId: string | null;
  gelatoStatus: string | null;
  linksSynced: boolean;
  lastErrorCode: string | null;
  lastObservedAt: string | null;
  lastWebhookAt: string | null;
  imageVersionId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  needsUpdate: NeedsUpdateResult;
  variants: StoreVariantView[];
  events: StoreEventView[];
};
