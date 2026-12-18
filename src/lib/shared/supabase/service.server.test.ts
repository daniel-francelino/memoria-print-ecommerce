import { beforeEach, describe, expect, it, vi } from "vitest";
import { logError } from "@/lib/shared/logger";
import {
  SERVICE_ROLE_KEY_ENV,
  SERVICE_URL_ENV,
  ServiceRpc,
  ServiceRpcError,
  ServiceRpcErrorCode,
  createServiceRpc,
  readProcessEnv,
  isServiceRpcName,
  type ServiceRpcName,
} from "./service.server";

vi.mock("@/lib/shared/logger", () => ({ logError: vi.fn() }));

beforeEach(() => {
  vi.mocked(logError).mockClear();
});

const SECRET = "secret-key-value-123";
const URL_VALUE = "https://example.supabase.co";

const env =
  (values: Record<string, string>) =>
  (name: string): string | undefined =>
    values[name];

const fullEnv = { [SERVICE_ROLE_KEY_ENV]: SECRET, [SERVICE_URL_ENV]: URL_VALUE };

const build = (
  rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null }),
  values: Record<string, string> = fullEnv,
) => {
  const createClient = vi.fn(() => ({ rpc }));
  return { call: createServiceRpc({ readEnv: env(values), createClient }), rpc, createClient };
};

const caught = async (promise: Promise<unknown>): Promise<ServiceRpcError> => {
  try {
    await promise;
  } catch (error) {
    return error as ServiceRpcError;
  }
  throw new Error("expected rejection");
};

describe("service rpc allowlist", () => {
  it("lists exactly the expected names", () => {
    expect(Object.values(ServiceRpc).sort()).toEqual([
      "custom_order_link_prepare",
      "customer_account_currency_set",
      "customer_account_erase",
      "customer_account_preferences_set",
      "customer_address_set_default",
      "customer_addresses_create",
      "customer_addresses_delete",
      "customer_addresses_list",
      "customer_addresses_update",
      "customer_auth_purge",
      "customer_cancel_prepare",
      "customer_credential_remove",
      "customer_custom_orders_list",
      "customer_email_change_confirm",
      "customer_email_change_request",
      "customer_favorites_ids",
      "customer_favorites_list",
      "customer_favorites_set",
      "customer_google_link_verify",
      "customer_invoice_document",
      "customer_invoices_list",
      "customer_login_code_live",
      "customer_login_request",
      "customer_login_verify",
      "customer_oauth_complete",
      "customer_oauth_start",
      "customer_order_cancel_state",
      "customer_order_get",
      "customer_order_receipt_ref",
      "customer_order_reorder_lines",
      "customer_orders_list",
      "customer_password_set",
      "customer_password_sign_in",
      "customer_pii_anonymise_due",
      "customer_profile_set",
      "customer_security_events_list",
      "customer_session_get",
      "customer_session_revoke",
      "customer_session_revoke_by_id",
      "customer_sessions_list",
      "customer_sessions_revoke_others",
      "customer_step_up_request",
      "customer_step_up_verify_code",
      "customer_step_up_verify_password",
      "customer_support_attachment_get",
      "customer_support_close",
      "customer_support_create",
      "customer_support_get",
      "customer_support_list",
      "customer_support_reply",
      "customer_unpaid_order_get",
      "customer_unpaid_orders_list",
      "email_event_ingest",
      "email_event_process",
      "email_events_purge",
      "email_suppression_check",
      "email_suppression_forget",
      "fx_rate_record_service",
      "fx_refresh_targets",
      "gateway_event_ingest",
      "gateway_event_process",
      "gateway_events_sweep",
      "jobs_claim",
      "jobs_complete",
      "jobs_defer",
      "jobs_enqueue",
      "jobs_fail",
      "jobs_purge",
      "jobs_scrub_payload",
      "newsletter_account_get",
      "newsletter_account_set",
      "newsletter_confirm",
      "newsletter_join",
      "newsletter_purge",
      "newsletter_unsubscribe",
      "order_shipping_billing_record",
      "payment_fx_pending",
      "payment_fx_record_service",
      "payment_reconcile_candidates",
      "payment_reconcile_record",
      "payment_refund_confirm",
      "payment_refund_lookup_failed",
      "payment_refund_orphans_list",
      "payment_refund_request",
      "payment_session_attach",
      "payment_session_create",
      "payment_session_expire_stale",
      "payment_sessions_expire_due",
      "payments_record_gateway",
      "pod_cancel_record",
      "pod_cancel_refund_target",
      "pod_cancel_request",
      "pod_event_confirm",
      "pod_event_confirm_target",
      "pod_event_ingest",
      "pod_event_process",
      "pod_event_reprocess",
      "pod_events_alert_sweep",
      "pod_events_due",
      "pod_exception_cost_record",
      "pod_exception_note",
      "pod_exception_open",
      "pod_exception_resolve",
      "pod_reprint_prepare",
      "pod_resend_prepare",
      "pod_send_claim",
      "pod_send_gate",
      "pod_send_record",
      "pod_send_split_flag",
      "pod_send_stuck_list",
      "pod_shipment_record",
      "pod_store_event_observe",
      "pod_submit_blocked_record",
      "pod_submit_context",
      "pod_submit_sweep",
      "pod_unsent_notify",
      "rate_limit_hit",
      "rate_limit_purge",
      "return_refund_target",
      "return_request_refund_link",
      "review_delete_own",
      "review_peek",
      "review_public_list",
      "review_request_dispatch",
      "review_request_live",
      "review_request_send_failed",
      "review_submit",
      "shop_analytics_count",
      "shop_analytics_purge",
      "shop_bag_country_count",
      "shop_cart_add",
      "shop_cart_claim",
      "shop_cart_clear",
      "shop_cart_create",
      "shop_cart_get",
      "shop_cart_remove",
      "shop_cart_set_currency",
      "shop_cart_set_quantity",
      "shop_carts_purge_expired",
      "shop_checkout_attach",
      "shop_checkout_begin_account",
      "shop_checkout_expire_checked",
      "shop_checkout_resume_load",
      "shop_checkout_session_renew",
      "shop_checkout_settle",
      "shop_checkout_status",
      "shop_checkouts_expire_candidates",
      "shop_checkouts_expire_due",
      "shop_city_count",
      "shop_client_event_count",
      "shop_funnel_record",
      "shop_live_quote_context",
      "shop_live_quote_record",
      "shop_orders_unpaid_scrub",
      "shop_payment_reminder_live",
      "shop_product_favorite_count",
      "shop_render_count",
      "shop_shipping_quotes_purge",
      "shop_tracking_code_live",
      "shop_tracking_codes_purge",
      "shop_tracking_request",
      "shop_tracking_verify",
      "shop_waitlist_confirm",
      "shop_waitlist_forget",
      "shop_waitlist_join",
      "shop_waitlist_purge",
      "support_attachments_purge_done",
      "support_attachments_purge_failed",
      "support_attachments_purge_list",
      "support_attachments_unreferenced",
    ]);
  });

  it("recognizes only listed names", () => {
    expect(isServiceRpcName("jobs_claim")).toBe(true);
    expect(isServiceRpcName("profiles_delete_all")).toBe(false);
    expect(isServiceRpcName(undefined)).toBe(false);
  });

  it("rejects names outside the list at runtime without touching the client", async () => {
    const { call, rpc, createClient } = build();
    await expect(call("drop_everything" as ServiceRpcName, {})).rejects.toMatchObject({
      code: ServiceRpcErrorCode.NotAllowed,
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("rejects prototype keys", async () => {
    const { call } = build();
    const error = await caught(call("constructor" as ServiceRpcName));
    expect(error.code).toBe(ServiceRpcErrorCode.NotAllowed);
  });
});

describe("service rpc call", () => {
  it("forwards name and args without mutation", async () => {
    const { call, rpc } = build();
    const args = { p_limit: 5, nested: { a: [1, 2] } };
    const snapshot = structuredClone(args);
    const data = await call(ServiceRpc.JobsClaim, args);
    expect(rpc).toHaveBeenCalledWith("jobs_claim", args);
    expect(rpc.mock.calls[0]?.[1]).toBe(args);
    expect(args).toEqual(snapshot);
    expect(data).toEqual({ ok: true });
  });

  it("creates the client once, with the environment values", async () => {
    const { call, createClient } = build();
    await call(ServiceRpc.JobsClaim);
    await call(ServiceRpc.JobsComplete);
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient).toHaveBeenCalledWith({ url: URL_VALUE, key: SECRET });
  });

  it("falls back to the public url variable", async () => {
    const { call, createClient } = build(undefined, {
      [SERVICE_ROLE_KEY_ENV]: SECRET,
      VITE_SUPABASE_URL: URL_VALUE,
    });
    await call(ServiceRpc.JobsClaim);
    expect(createClient).toHaveBeenCalledWith({ url: URL_VALUE, key: SECRET });
  });

  it("fails closed when the key is missing", async () => {
    const { call, rpc, createClient } = build(undefined, { [SERVICE_URL_ENV]: URL_VALUE });
    await expect(call(ServiceRpc.JobsClaim)).rejects.toMatchObject({
      code: ServiceRpcErrorCode.Unavailable,
    });
    expect(createClient).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when the url is missing", async () => {
    const { call } = build(undefined, { [SERVICE_ROLE_KEY_ENV]: SECRET });
    await expect(call(ServiceRpc.JobsClaim)).rejects.toMatchObject({
      code: ServiceRpcErrorCode.Unavailable,
    });
  });

  it("never leaks the key when the client factory throws", async () => {
    const call = createServiceRpc({
      readEnv: env(fullEnv),
      createClient: () => {
        throw new Error(`bad key ${SECRET}`);
      },
    });
    const error = await caught(call(ServiceRpc.JobsClaim));
    expect(error).toBeInstanceOf(ServiceRpcError);
    expect(JSON.stringify([error.message, error.stack, error.code])).not.toContain(SECRET);
    expect(error.cause).toBeUndefined();
  });

  it("drops a cause that carries the secret and logs only a fixed code", async () => {
    const call = createServiceRpc({
      readEnv: env(fullEnv),
      createClient: () => {
        throw new Error("failed", { cause: new Error(SECRET) });
      },
    });
    const error = await caught(call(ServiceRpc.JobsClaim, { email: "email@example.com" }));
    expect(error.cause).toBeUndefined();
    expect(error.code).toBe(ServiceRpcErrorCode.Unavailable);
    const logged = JSON.stringify(vi.mocked(logError).mock.calls);
    expect(logged).toContain(ServiceRpcErrorCode.Unavailable);
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain("email@example.com");
  });

  it("logs only a fixed code on a transport failure", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error(SECRET, { cause: SECRET }));
    const { call } = build(rpc);
    const error = await caught(call(ServiceRpc.JobsFail, { email: "email@example.com" }));
    expect(error.cause).toBeUndefined();
    const logged = JSON.stringify(vi.mocked(logError).mock.calls);
    expect(logged).toContain(ServiceRpcErrorCode.Failed);
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain("email@example.com");
  });

  it("exposes the postgres code and keeps the redacted message", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: "duplicate", code: "23505" } });
    const { call } = build(rpc);
    const error = await caught(call(ServiceRpc.JobsEnqueue));
    expect(error.pgCode).toBe("23505");
    expect(error.code).toBe(ServiceRpcErrorCode.Failed);
  });

  it("has no postgres code when the database gives none and falls back on an empty message", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "" } });
    const { call } = build(rpc);
    const error = await caught(call(ServiceRpc.JobsEnqueue));
    expect(error.pgCode).toBeNull();
    expect(error.message).toBe(ServiceRpcErrorCode.Failed);
  });

  it("returns the raw data when there is no parser", async () => {
    const { call } = build();
    expect(await call(ServiceRpc.JobsClaim)).toEqual({ ok: true });
  });

  it("returns the parsed data", async () => {
    const { call } = build();
    const parsed = await call(ServiceRpc.JobsClaim, {}, { parse: () => 42 });
    expect(parsed).toBe(42);
  });

  it("maps a parser failure to a fixed invalid-response error", async () => {
    const { call } = build();
    const error = await caught(
      call(
        ServiceRpc.JobsClaim,
        {},
        {
          parse: () => {
            throw new Error(`ok ${SECRET}`);
          },
        },
      ),
    );
    expect(error.code).toBe(ServiceRpcErrorCode.InvalidResponse);
    expect(error.message).not.toContain(SECRET);
  });

  it("redacts the key from database errors", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: `boom ${SECRET}` } });
    const { call } = build(rpc);
    const error = await caught(call(ServiceRpc.JobsFail, { p_job: 1 }));
    expect(error.code).toBe(ServiceRpcErrorCode.Failed);
    expect(error.message).toContain("boom");
    expect(error.message).not.toContain(SECRET);
  });

  it("maps a thrown transport error without exposing args or key", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error(`${SECRET} email@example.com`));
    const { call } = build(rpc);
    const error = await caught(call(ServiceRpc.JobsFail, { email: "email@example.com" }));
    expect(error.code).toBe(ServiceRpcErrorCode.Failed);
    expect(error.message).not.toContain(SECRET);
    expect(error.message).not.toContain("email@example.com");
  });
});

describe("readProcessEnv", () => {
  it("trims values and treats blanks as missing", () => {
    vi.stubEnv("L16_TEST_VALUE", "  padded  ");
    vi.stubEnv("L16_TEST_BLANK", "   ");
    expect(readProcessEnv("L16_TEST_VALUE")).toBe("padded");
    expect(readProcessEnv("L16_TEST_BLANK")).toBeUndefined();
    expect(readProcessEnv("L16_TEST_ABSENT")).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it("returns undefined when process is not defined", () => {
    vi.stubGlobal("process", undefined);
    expect(readProcessEnv("ANY")).toBeUndefined();
    vi.unstubAllGlobals();
  });
});
