import { z } from "zod";
import { getAccountOrderSchema } from "@/lib/site/shop/account/account-orders-types";

export const ACCOUNT_INVOICE_URL_SECONDS = 300;
export const ACCOUNT_INVOICE_DOWNLOAD_NAME = "documento.pdf";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export const isSafeInvoiceUrl = (value: string, allowLocalHttp: boolean): boolean => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  return allowLocalHttp && url.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname);
};

export const AccountInvoiceKind = { Invoice: "invoice", CreditNote: "credit_note" } as const;
export type AccountInvoiceKind = (typeof AccountInvoiceKind)[keyof typeof AccountInvoiceKind];

export const AccountInvoicesStatus = { Ok: "ok", None: "none" } as const;
export const AccountInvoiceDocumentStatus = {
  Ok: "ok",
  None: "none",
  NotFound: "not_found",
} as const;

export const AccountInvoicesFailure = {
  ListFailed: "account_invoices_list_failed",
  DocumentFailed: "account_invoice_document_failed",
  SignFailed: "account_invoice_sign_failed",
  RateLimited: "account_invoices_rate_limited",
} as const;

export const listAccountInvoicesSchema = getAccountOrderSchema;
export type ListAccountInvoices = z.infer<typeof listAccountInvoicesSchema>;

export const getAccountInvoiceUrlSchema = z.object({
  number: getAccountOrderSchema.shape.number,
  document: z.string().uuid(),
});
export type GetAccountInvoiceUrl = z.infer<typeof getAccountInvoiceUrlSchema>;

export const accountInvoiceSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum([AccountInvoiceKind.Invoice, AccountInvoiceKind.CreditNote]),
    series: z.string(),
    number: z.string(),
    issuedAt: z.string(),
  })
  .strict();
export type AccountInvoice = z.infer<typeof accountInvoiceSchema>;

export const accountInvoicesAnswerSchema = z.union([
  z.object({ status: z.literal(AccountInvoicesStatus.Ok), items: z.array(accountInvoiceSchema) }),
  z.object({ status: z.literal(AccountInvoicesStatus.None) }),
]);

export const accountInvoiceDocumentAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountInvoiceDocumentStatus.Ok),
    path: z.string().min(1).max(500),
  }),
  z.object({ status: z.literal(AccountInvoiceDocumentStatus.None) }),
  z.object({ status: z.literal(AccountInvoiceDocumentStatus.NotFound) }),
]);

export type AccountInvoicesOutcome = { ok: true; items: AccountInvoice[] } | { ok: false };
export type AccountInvoiceUrlOutcome = { ok: true; url: string } | { ok: false };
