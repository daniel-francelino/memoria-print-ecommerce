export const AnalyticsEvent = {
  ProductView: "product_view",
  AddToBag: "add_to_bag",
  CheckoutBegin: "checkout_begin",
  Paid: "paid",
  AccountGateSeen: "account_gate_seen",
  AccountGateDone: "account_gate_done",
} as const;

export type AnalyticsEventValue = (typeof AnalyticsEvent)[keyof typeof AnalyticsEvent];

export const ANALYTICS_COUNTER_EVENTS: readonly AnalyticsEventValue[] = [
  AnalyticsEvent.ProductView,
  AnalyticsEvent.AddToBag,
];

export const ACCOUNT_GATE_EVENTS: readonly AnalyticsEventValue[] = [
  AnalyticsEvent.AccountGateSeen,
  AnalyticsEvent.AccountGateDone,
];

export const ANALYTICS_UNDETERMINED_LANGUAGE = "und";
export const ANALYTICS_RETENTION_MONTHS = 13;
