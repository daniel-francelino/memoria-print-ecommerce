import { z } from "zod";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodStoreProduct } from "@/lib/shared/pod/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { isRemoteNotFound } from "@/lib/erp/pod/store-errors";
import { sha256Hex } from "@/lib/erp/pod/store-lifecycle";
import { PodConfirmOutcome, type PodWebhookRpc } from "@/lib/erp/pod/webhook/types";

const STATUS_PATTERN = /^[a-z0-9_.:-]{1,60}$/;
const ERROR_CODE_PATTERN = /^[A-Za-z0-9_.:-]{1,80}$/;
const CORRELATION_TAG_PATTERN = /^mp-[0-9a-f]{12}$/;
const TITLE_MAX = 500;

export const PodStoreObservationKind = {
  Found: "found",
  NotFound: "not_found",
  StoreMismatch: "store_mismatch",
} as const;
export type PodStoreObservationKind =
  (typeof PodStoreObservationKind)[keyof typeof PodStoreObservationKind];

export type PodStoreObservation =
  | {
      kind: typeof PodStoreObservationKind.Found;
      status?: string;
      errorCode?: string;
      storeId?: string;
      tag?: string;
      variants: { gelatoVariantId: string; productUid: string; connectionStatus: string }[];
      adopt?: { title: string; descriptionHash: string };
    }
  | { kind: typeof PodStoreObservationKind.NotFound; storeId?: string }
  | { kind: typeof PodStoreObservationKind.StoreMismatch };

export const storeTargetSchema = z.object({
  product_id: z.string().min(1).optional(),
  store_id: z.string().min(1).optional(),
  adoptable: z.boolean().optional(),
  fresh: z.boolean().optional(),
});
export type PodStoreEventTarget = z.infer<typeof storeTargetSchema>;

export async function buildFoundObservation(
  product: PodStoreProduct,
  adoptable: boolean,
): Promise<PodStoreObservation> {
  const status = product.status.toLowerCase();
  const tag = product.tags.find((item) => CORRELATION_TAG_PATTERN.test(item));
  const title = product.title.trim().slice(0, TITLE_MAX);
  const adopt =
    adoptable && tag !== undefined && title !== ""
      ? { title, descriptionHash: await sha256Hex(product.descriptionHtml) }
      : undefined;
  return {
    kind: PodStoreObservationKind.Found,
    ...(STATUS_PATTERN.test(status) ? { status } : {}),
    ...(product.publishingErrorCode && ERROR_CODE_PATTERN.test(product.publishingErrorCode)
      ? { errorCode: product.publishingErrorCode }
      : {}),
    ...(product.storeId ? { storeId: product.storeId } : {}),
    ...(tag === undefined ? {} : { tag }),
    variants: product.variants.map((item) => ({
      gelatoVariantId: item.id,
      productUid: item.productUid,
      connectionStatus: item.connection,
    })),
    ...(adopt === undefined ? {} : { adopt }),
  };
}

export type PodStoreObserveDeps = {
  rpc: PodWebhookRpc;
  resolveProvider: () => PodProvider | null;
  expectedStoreId?: string | undefined;
};

async function observe(
  deps: PodStoreObserveDeps,
  target: PodStoreEventTarget,
): Promise<PodStoreObservation | PodConfirmOutcome> {
  if (target.product_id === undefined) return PodConfirmOutcome.StoreNoProduct;
  if (
    deps.expectedStoreId !== undefined &&
    target.store_id !== undefined &&
    target.store_id !== deps.expectedStoreId
  ) {
    return { kind: PodStoreObservationKind.StoreMismatch };
  }
  const provider = deps.resolveProvider();
  if (provider === null || provider.getStoreProduct === undefined) {
    return PodConfirmOutcome.NotConfigured;
  }
  try {
    const product = await provider.getStoreProduct(target.product_id);
    return await buildFoundObservation(product, target.adoptable === true);
  } catch (error) {
    if (isRemoteNotFound(error)) {
      return {
        kind: PodStoreObservationKind.NotFound,
        ...(deps.expectedStoreId === undefined ? {} : { storeId: deps.expectedStoreId }),
      };
    }
    throw error;
  }
}

export async function observeStoreEvent(
  deps: PodStoreObserveDeps,
  eventId: string,
  target: PodStoreEventTarget,
): Promise<PodConfirmOutcome> {
  if (target.fresh) return PodConfirmOutcome.Fresh;
  const observation = await observe(deps, target);
  if (typeof observation === "string") return observation;
  await deps.rpc(ServiceRpc.PodStoreEventObserve, {
    p_event: eventId,
    p_observation: observation,
  });
  return PodConfirmOutcome.StoreObserved;
}
