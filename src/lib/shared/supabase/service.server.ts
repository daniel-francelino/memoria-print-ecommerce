import { createClient } from "@supabase/supabase-js";
import { logError } from "@/lib/shared/logger";

export const ServiceRpc = {
  PaymentsRecordGateway: "payments_record_gateway",
  GatewayEventIngest: "gateway_event_ingest",
  GatewayEventProcess: "gateway_event_process",
  GatewayEventsSweep: "gateway_events_sweep",
  PaymentSessionExpireStale: "payment_session_expire_stale",
  CustomOrderLinkPrepare: "custom_order_link_prepare",
  PaymentSessionAttach: "payment_session_attach",
  PaymentSessionCreate: "payment_session_create",
  PaymentRefundRequest: "payment_refund_request",
  PaymentRefundConfirm: "payment_refund_confirm",
  PaymentRefundOrphansList: "payment_refund_orphans_list",
  PaymentRefundLookupFailed: "payment_refund_lookup_failed",
  PaymentSessionsExpireDue: "payment_sessions_expire_due",
  PaymentReconcileCandidates: "payment_reconcile_candidates",
  PaymentReconcileRecord: "payment_reconcile_record",
  JobsClaim: "jobs_claim",
  JobsComplete: "jobs_complete",
  JobsFail: "jobs_fail",
  JobsDefer: "jobs_defer",
  JobsEnqueue: "jobs_enqueue",
  JobsScrubPayload: "jobs_scrub_payload",
  PodCancelRecord: "pod_cancel_record",
  PodCancelRefundTarget: "pod_cancel_refund_target",
  PodCancelRequest: "pod_cancel_request",
  PodEventConfirm: "pod_event_confirm",
  PodEventConfirmTarget: "pod_event_confirm_target",
  PodEventIngest: "pod_event_ingest",
  PodEventProcess: "pod_event_process",
  PodEventReprocess: "pod_event_reprocess",
  PodEventsAlertSweep: "pod_events_alert_sweep",
  PodEventsDue: "pod_events_due",
  PodStoreEventObserve: "pod_store_event_observe",
  PodExceptionCostRecord: "pod_exception_cost_record",
  PodExceptionNote: "pod_exception_note",
  PodExceptionOpen: "pod_exception_open",
  PodExceptionResolve: "pod_exception_resolve",
  PodReprintPrepare: "pod_reprint_prepare",
  PodResendPrepare: "pod_resend_prepare",
  PodSendGate: "pod_send_gate",
  PodSendClaim: "pod_send_claim",
  PodSendRecord: "pod_send_record",
  PodSendSplitFlag: "pod_send_split_flag",
  PodSendStuckList: "pod_send_stuck_list",
  PodShipmentRecord: "pod_shipment_record",
  PodSubmitBlockedRecord: "pod_submit_blocked_record",
  PodSubmitContext: "pod_submit_context",
  PodSubmitSweep: "pod_submit_sweep",
  PodUnsentNotify: "pod_unsent_notify",
  ReturnRefundTarget: "return_refund_target",
  ReturnRequestRefundLink: "return_request_refund_link",
  RateLimitHit: "rate_limit_hit",
  RateLimitPurge: "rate_limit_purge",
  ShopAnalyticsCount: "shop_analytics_count",
  ShopAnalyticsPurge: "shop_analytics_purge",
  ShopBagCountryCount: "shop_bag_country_count",
  ShopCityCount: "shop_city_count",
  ShopClientEventCount: "shop_client_event_count",
  ShopRenderCount: "shop_render_count",
  ShopCartCreate: "shop_cart_create",
  ShopCartGet: "shop_cart_get",
  ShopCartAdd: "shop_cart_add",
  ShopCartSetQuantity: "shop_cart_set_quantity",
  ShopCartRemove: "shop_cart_remove",
  ShopCartClear: "shop_cart_clear",
  ShopCartSetCurrency: "shop_cart_set_currency",
  ShopCartClaim: "shop_cart_claim",
  ShopCartsPurgeExpired: "shop_carts_purge_expired",
  ShopCheckoutBeginAccount: "shop_checkout_begin_account",
  ShopCheckoutAttach: "shop_checkout_attach",
  ShopCheckoutSettle: "shop_checkout_settle",
  ShopCheckoutsExpireDue: "shop_checkouts_expire_due",
  ShopCheckoutsExpireCandidates: "shop_checkouts_expire_candidates",
  ShopCheckoutExpireChecked: "shop_checkout_expire_checked",
  ShopOrdersUnpaidScrub: "shop_orders_unpaid_scrub",
  ShopCheckoutResumeLoad: "shop_checkout_resume_load",
  ShopCheckoutSessionRenew: "shop_checkout_session_renew",
  ShopCheckoutStatus: "shop_checkout_status",
  CustomerUnpaidOrdersList: "customer_unpaid_orders_list",
  CustomerUnpaidOrderGet: "customer_unpaid_order_get",
  ShopFunnelRecord: "shop_funnel_record",
  ShopLiveQuoteContext: "shop_live_quote_context",
  ShopLiveQuoteRecord: "shop_live_quote_record",
  ShopShippingQuotesPurge: "shop_shipping_quotes_purge",
  OrderShippingBillingRecord: "order_shipping_billing_record",
  ShopWaitlistConfirm: "shop_waitlist_confirm",
  ShopWaitlistForget: "shop_waitlist_forget",
  ShopWaitlistJoin: "shop_waitlist_join",
  ShopWaitlistPurge: "shop_waitlist_purge",
  NewsletterJoin: "newsletter_join",
  NewsletterConfirm: "newsletter_confirm",
  NewsletterUnsubscribe: "newsletter_unsubscribe",
  NewsletterAccountSet: "newsletter_account_set",
  NewsletterAccountGet: "newsletter_account_get",
  NewsletterPurge: "newsletter_purge",
  EmailEventIngest: "email_event_ingest",
  EmailEventProcess: "email_event_process",
  EmailSuppressionCheck: "email_suppression_check",
  EmailSuppressionForget: "email_suppression_forget",
  EmailEventsPurge: "email_events_purge",
  CustomerSupportAttachmentGet: "customer_support_attachment_get",
  CustomerSupportClose: "customer_support_close",
  CustomerSupportCreate: "customer_support_create",
  CustomerSupportGet: "customer_support_get",
  CustomerSupportList: "customer_support_list",
  CustomerSupportReply: "customer_support_reply",
  SupportAttachmentsPurgeDone: "support_attachments_purge_done",
  SupportAttachmentsPurgeFailed: "support_attachments_purge_failed",
  SupportAttachmentsPurgeList: "support_attachments_purge_list",
  SupportAttachmentsUnreferenced: "support_attachments_unreferenced",
  JobsPurge: "jobs_purge",
  FxRateRecordService: "fx_rate_record_service",
  FxRefreshTargets: "fx_refresh_targets",
  PaymentFxPending: "payment_fx_pending",
  PaymentFxRecordService: "payment_fx_record_service",
  ShopPaymentReminderLive: "shop_payment_reminder_live",
  ShopTrackingCodeLive: "shop_tracking_code_live",
  ShopTrackingCodesPurge: "shop_tracking_codes_purge",
  ShopTrackingRequest: "shop_tracking_request",
  ShopTrackingVerify: "shop_tracking_verify",
  CustomerAccountPreferencesSet: "customer_account_preferences_set",
  CustomerAccountCurrencySet: "customer_account_currency_set",
  CustomerAccountErase: "customer_account_erase",
  CustomerAuthPurge: "customer_auth_purge",
  CustomerPiiAnonymiseDue: "customer_pii_anonymise_due",
  CustomerCustomOrdersList: "customer_custom_orders_list",
  CustomerCancelPrepare: "customer_cancel_prepare",
  CustomerInvoiceDocument: "customer_invoice_document",
  CustomerInvoicesList: "customer_invoices_list",
  CustomerOrderGet: "customer_order_get",
  CustomerOrderReceiptRef: "customer_order_receipt_ref",
  CustomerOrderCancelState: "customer_order_cancel_state",
  CustomerOrdersList: "customer_orders_list",
  CustomerOrderReorderLines: "customer_order_reorder_lines",
  CustomerCredentialRemove: "customer_credential_remove",
  CustomerAddressSetDefault: "customer_address_set_default",
  CustomerAddressesCreate: "customer_addresses_create",
  CustomerAddressesDelete: "customer_addresses_delete",
  CustomerAddressesList: "customer_addresses_list",
  CustomerAddressesUpdate: "customer_addresses_update",
  CustomerProfileSet: "customer_profile_set",
  CustomerFavoritesIds: "customer_favorites_ids",
  ShopProductFavoriteCount: "shop_product_favorite_count",
  ReviewRequestDispatch: "review_request_dispatch",
  ReviewRequestLive: "review_request_live",
  ReviewRequestSendFailed: "review_request_send_failed",
  ReviewPeek: "review_peek",
  ReviewSubmit: "review_submit",
  ReviewDeleteOwn: "review_delete_own",
  ReviewPublicList: "review_public_list",
  CustomerFavoritesList: "customer_favorites_list",
  CustomerFavoritesSet: "customer_favorites_set",
  CustomerEmailChangeConfirm: "customer_email_change_confirm",
  CustomerEmailChangeRequest: "customer_email_change_request",
  CustomerGoogleLinkVerify: "customer_google_link_verify",
  CustomerOauthComplete: "customer_oauth_complete",
  CustomerOauthStart: "customer_oauth_start",
  CustomerLoginCodeLive: "customer_login_code_live",
  CustomerLoginRequest: "customer_login_request",
  CustomerLoginVerify: "customer_login_verify",
  CustomerPasswordSet: "customer_password_set",
  CustomerPasswordSignIn: "customer_password_sign_in",
  CustomerSecurityEventsList: "customer_security_events_list",
  CustomerSessionGet: "customer_session_get",
  CustomerSessionRevoke: "customer_session_revoke",
  CustomerSessionRevokeById: "customer_session_revoke_by_id",
  CustomerSessionsList: "customer_sessions_list",
  CustomerSessionsRevokeOthers: "customer_sessions_revoke_others",
  CustomerStepUpRequest: "customer_step_up_request",
  CustomerStepUpVerifyCode: "customer_step_up_verify_code",
  CustomerStepUpVerifyPassword: "customer_step_up_verify_password",
} as const;

export type ServiceRpcName = (typeof ServiceRpc)[keyof typeof ServiceRpc];

export type ServiceRpcArgs = Record<string, unknown>;

export const ServiceRpcErrorCode = {
  NotAllowed: "service_rpc_not_allowed",
  Unavailable: "service_unavailable",
  Failed: "service_rpc_failed",
  InvalidResponse: "service_rpc_invalid_response",
} as const;

export type ServiceRpcErrorCodeValue =
  (typeof ServiceRpcErrorCode)[keyof typeof ServiceRpcErrorCode];

export class ServiceRpcError extends Error {
  readonly code: ServiceRpcErrorCodeValue;
  readonly pgCode: string | null;

  constructor(
    code: ServiceRpcErrorCodeValue,
    message: string = code,
    pgCode: string | null = null,
  ) {
    super(message);
    this.name = "ServiceRpcError";
    this.code = code;
    this.pgCode = pgCode;
  }
}

export const SERVICE_ROLE_KEY_ENV = "SUPABASE_SERVICE_ROLE_KEY";
export const SERVICE_URL_ENV = "SUPABASE_URL";
export const SERVICE_URL_FALLBACK_ENV = "VITE_SUPABASE_URL";

export type ServiceRpcClient = {
  rpc: (
    name: string,
    args: ServiceRpcArgs,
  ) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

export type ServiceClientConfig = { url: string; key: string };

export type ServiceRpcDeps = {
  readEnv: (name: string) => string | undefined;
  createClient: (config: ServiceClientConfig) => ServiceRpcClient;
};

export type ServiceRpcParser<T> = { parse: (data: unknown) => T };

type ServiceRpcCall = {
  (name: ServiceRpcName, args?: ServiceRpcArgs): Promise<unknown>;
  <T>(name: ServiceRpcName, args: ServiceRpcArgs, parser: ServiceRpcParser<T>): Promise<T>;
};

const allowedNames: ReadonlySet<string> = new Set(Object.values(ServiceRpc));

export const isServiceRpcName = (name: unknown): name is ServiceRpcName =>
  typeof name === "string" && allowedNames.has(name);

const REDACTED = "[redacted]";

const redact = (text: string, secret: string) =>
  secret === "" ? text : text.split(secret).join(REDACTED);

const LOG_TAG = "service_rpc";

export const createServiceRpc = (deps: ServiceRpcDeps) => {
  let client: ServiceRpcClient | null = null;
  let key = "";

  const resolveClient = (): ServiceRpcClient => {
    if (client) return client;
    const url = deps.readEnv(SERVICE_URL_ENV) ?? deps.readEnv(SERVICE_URL_FALLBACK_ENV);
    const secret = deps.readEnv(SERVICE_ROLE_KEY_ENV);
    if (!url || !secret) {
      logError(LOG_TAG, ServiceRpcErrorCode.Unavailable);
      throw new ServiceRpcError(ServiceRpcErrorCode.Unavailable);
    }
    key = secret;
    try {
      client = deps.createClient({ url, key: secret });
    } catch {
      logError(LOG_TAG, ServiceRpcErrorCode.Unavailable);
      throw new ServiceRpcError(ServiceRpcErrorCode.Unavailable);
    }
    return client;
  };

  async function call(
    name: ServiceRpcName,
    args: ServiceRpcArgs = {},
    parser?: ServiceRpcParser<unknown>,
  ): Promise<unknown> {
    if (!isServiceRpcName(name)) throw new ServiceRpcError(ServiceRpcErrorCode.NotAllowed);
    const active = resolveClient();
    let result: Awaited<ReturnType<ServiceRpcClient["rpc"]>>;
    try {
      result = await active.rpc(name, args);
    } catch {
      logError(LOG_TAG, ServiceRpcErrorCode.Failed);
      throw new ServiceRpcError(ServiceRpcErrorCode.Failed);
    }
    if (result.error) {
      throw new ServiceRpcError(
        ServiceRpcErrorCode.Failed,
        redact(result.error.message, key) || ServiceRpcErrorCode.Failed,
        result.error.code ?? null,
      );
    }
    if (!parser) return result.data;
    try {
      return parser.parse(result.data);
    } catch {
      throw new ServiceRpcError(ServiceRpcErrorCode.InvalidResponse);
    }
  }

  return call as ServiceRpcCall;
};

export const readProcessEnv = (name: string): string | undefined => {
  const value = typeof process !== "undefined" ? process.env[name] : undefined;
  return value && value.trim() !== "" ? value.trim() : undefined;
};

export const serviceRpc = createServiceRpc({
  readEnv: readProcessEnv,
  createClient: ({ url, key }) =>
    createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
});
