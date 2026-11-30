import { z } from "zod";
import { TIME_ZONE } from "@/lib/shared/format";
import { InvoiceKind } from "./invoices-types";

const id = z.string().uuid();
const NUMBER_MAX = 40;
const SERIES_MAX = 20;
const ISSUER_MAX = 80;
const REASON_MAX = 300;
const DATE_ERROR = "Use uma data válida, que não seja futura.";

export const ISSUED_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const todayInLisbon = (now: Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);

export const isRealDate = (value: string) => {
  if (!ISSUED_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

export const isIssuedDateAllowed = (value: string, now: Date = new Date()) =>
  isRealDate(value) && value <= todayInLisbon(now);

export const registerInvoiceSchema = z
  .object({
    orderId: id,
    orderVersion: z.number().int().min(1),
    kind: z.nativeEnum(InvoiceKind),
    creditsInvoiceId: id.optional(),
    series: z.string().trim().max(SERIES_MAX, "Use no máximo 20 caracteres."),
    number: z
      .string()
      .trim()
      .min(1, "Indique o número do documento.")
      .max(NUMBER_MAX, "Use no máximo 40 caracteres."),
    issuedAt: z.string().refine((value) => isIssuedDateAllowed(value), DATE_ERROR),
    issuerRef: z
      .string()
      .trim()
      .min(1, "Indique o software ou a referência do emissor.")
      .max(ISSUER_MAX, "Use no máximo 80 caracteres."),
    attachmentId: z.string().uuid("Escolha o PDF do documento."),
  })
  .refine((value) => (value.kind === InvoiceKind.CreditNote) === Boolean(value.creditsInvoiceId), {
    message: "A nota de crédito precisa indicar a fatura que ela credita.",
    path: ["creditsInvoiceId"],
  });

export const voidInvoiceSchema = z.object({
  invoiceId: id,
  reason: z
    .string()
    .trim()
    .min(3, "Indique o motivo.")
    .max(REASON_MAX, "Use no máximo 300 caracteres."),
});

export const invoiceOrderRefSchema = z.object({ orderId: id });
