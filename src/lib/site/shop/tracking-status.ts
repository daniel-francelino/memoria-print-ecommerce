import { TRACKING_STATUS_KEYS, type ShopTexts } from "@/lib/site/shop/shop-texts";

export const isTrackingStatus = (value: string): value is (typeof TRACKING_STATUS_KEYS)[number] =>
  (TRACKING_STATUS_KEYS as readonly string[]).includes(value);

export const trackingStatusLabel = (status: string, texts: ShopTexts["track"]) =>
  isTrackingStatus(status) ? texts.statuses[status] : texts.statusFallback;
