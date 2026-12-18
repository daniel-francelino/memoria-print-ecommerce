import { createServerFn } from "@tanstack/react-start";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import {
  invoiceOrderRefSchema,
  registerInvoiceSchema,
  voidInvoiceSchema,
} from "./invoices-schemas";
import type {
  InvoiceDocumentOption,
  InvoiceKind,
  PendingInvoiceOrder,
  RegisteredInvoice,
} from "./invoices-types";

const PENDING_LIMIT = 200;
const REGISTERED_LIMIT = 50;
const PDF_MIME = "application/pdf";
const ATTACHMENT_ACTIVE = "active";

export const listOrdersWithoutInvoice = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ rows: PendingInvoiceOrder[] }>> => {
    const caller = await requireActionServer(Action.Shop.Invoice);
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("shop_orders_without_invoice")
      .select("*")
      .order("paid_at", { ascending: true })
      .limit(PENDING_LIMIT);
    if (error) return fail(error, "Não foi possível carregar os pedidos sem fatura.");
    return {
      ok: true,
      rows: (data ?? []).map((row) => ({
        orderId: row.order_id ?? "",
        orderNumber: row.order_number ?? "",
        orderStatus: row.order_status ?? "",
        orderVersion: row.order_version ?? 0,
        paidAt: row.paid_at,
        currency: row.currency,
        totalCents: row.total_cents,
      })),
    };
  },
);

export const listRegisteredInvoices = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ rows: RegisteredInvoice[] }>> => {
    const caller = await requireActionServer(Action.Shop.Invoice);
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("shop_invoices")
      .select(
        "id, order_id, kind, series, number, issued_at, credits_invoice_id, orders!inner(number, version)",
      )
      .is("voided_at", null)
      .order("created_at", { ascending: false })
      .limit(REGISTERED_LIMIT);
    if (error) return fail(error, "Não foi possível carregar as faturas registradas.");
    return {
      ok: true,
      rows: (data ?? []).map((row) => ({
        id: row.id,
        orderId: row.order_id,
        orderNumber: row.orders.number ?? "",
        orderVersion: row.orders.version,
        kind: row.kind as InvoiceKind,
        series: row.series,
        number: row.number,
        issuedAt: row.issued_at,
        creditsInvoiceId: row.credits_invoice_id,
      })),
    };
  },
);

export const listInvoiceDocuments = createServerFn({ method: "GET" })
  .validator(invoiceOrderRefSchema)
  .handler(async ({ data }): Promise<Result<{ documents: InvoiceDocumentOption[] }>> => {
    const caller = await requireActionServer(Action.Shop.Invoice);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("order_attachments")
      .select("id, title, original_name")
      .eq("order_id", data.orderId)
      .eq("status", ATTACHMENT_ACTIVE)
      .eq("mime", PDF_MIME)
      .order("created_at", { ascending: false });
    if (error) return fail(error, "Não foi possível carregar os PDFs do pedido.");
    return {
      ok: true,
      documents: (rows ?? []).map((row) => ({
        id: row.id,
        title: row.title,
        originalName: row.original_name,
      })),
    };
  });

export const registerInvoice = createServerFn({ method: "POST" })
  .validator(registerInvoiceSchema)
  .handler(async ({ data }): Promise<Result<{ invoiceId: string }>> => {
    const caller = await requireActionServer(Action.Shop.Invoice);
    if (!caller) return denied;

    const { data: invoiceId, error } = await caller.supabase.rpc("shop_invoice_register", {
      p_order: data.orderId,
      p_kind: data.kind,
      p_series: data.series,
      p_number: data.number,
      p_issued_at: data.issuedAt,
      p_issuer_ref: data.issuerRef,
      p_attachment: data.attachmentId,
      p_order_version: data.orderVersion,
      p_credits: data.creditsInvoiceId ?? null,
    });
    if (error) return fail(error, "Não foi possível registrar a fatura.");
    return { ok: true, invoiceId };
  });

export const voidInvoice = createServerFn({ method: "POST" })
  .validator(voidInvoiceSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Shop.Invoice);
    if (!caller) return denied;

    const { error } = await caller.supabase.rpc("shop_invoice_void", {
      p_invoice: data.invoiceId,
      p_reason: data.reason,
    });
    if (error) return fail(error, "Não foi possível anular a fatura.");
    return { ok: true };
  });
