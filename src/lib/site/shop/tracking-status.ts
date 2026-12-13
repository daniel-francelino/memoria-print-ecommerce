import { ORDER_STAGE_KEYS, TRACKING_STATUS_KEYS, type ShopTexts } from "@/lib/site/shop/shop-texts";

export type OrderStageKey = (typeof ORDER_STAGE_KEYS)[number];

export const isTrackingStatus = (value: string): value is (typeof TRACKING_STATUS_KEYS)[number] =>
  (TRACKING_STATUS_KEYS as readonly string[]).includes(value);

export const isOrderStage = (value: string | undefined): value is OrderStageKey =>
  value !== undefined && (ORDER_STAGE_KEYS as readonly string[]).includes(value);

export const trackingStatusLabel = (status: string, texts: ShopTexts["track"]) =>
  isTrackingStatus(status) ? texts.statuses[status] : texts.statusFallback;

export const orderStageLabel = (
  order: { status: string; stage?: string | undefined },
  texts: ShopTexts["track"],
) =>
  isOrderStage(order.stage) ? texts.stages[order.stage] : trackingStatusLabel(order.status, texts);
