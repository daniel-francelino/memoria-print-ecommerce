import type { ValueOf } from "@/lib/shared/enums";

export const InvoiceKind = {
  Invoice: "invoice",
  CreditNote: "credit_note",
} as const;
export type InvoiceKind = ValueOf<typeof InvoiceKind>;

export const invoiceKindLabels: Record<InvoiceKind, string> = {
  [InvoiceKind.Invoice]: "Fatura",
  [InvoiceKind.CreditNote]: "Nota de crédito",
};

export type PendingInvoiceOrder = {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  orderVersion: number;
  paidAt: string | null;
  currency: string | null;
  totalCents: number | null;
};

export type InvoiceDocumentOption = {
  id: string;
  title: string;
  originalName: string | null;
};

export type RegisteredInvoice = {
  id: string;
  orderId: string;
  orderNumber: string;
  orderVersion: number;
  kind: InvoiceKind;
  series: string;
  number: string;
  issuedAt: string;
  creditsInvoiceId: string | null;
};
