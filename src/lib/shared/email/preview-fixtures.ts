import type { TemplateInput } from "@/lib/shared/email/templates";
import {
  EmailAccountCodePurpose,
  EmailSecurityEvent,
  EmailTemplate,
} from "@/lib/shared/email/types";

const ORDER_NUMBER = "MP-2026-0042";
const CONFIRM_URL = "https://memoriaprint.pt/shop/waitlist/confirm?token=preview-confirm";
const FORGET_URL = "https://memoriaprint.pt/shop/waitlist/forget?token=preview-forget";
const NEWSLETTER_CONFIRM_URL = "https://memoriaprint.pt/newsletter/confirm?token=preview-confirm";
const NEWSLETTER_UNSUBSCRIBE_URL =
  "https://memoriaprint.pt/newsletter/unsubscribe?token=preview-unsubscribe";
const TICKET_URL = "https://memoriaprint.pt/pt/conta/apoio/42";
const ORDER_URL = "https://memoriaprint.pt/pt/conta/pedidos/MP-2026-0042";
const TRACKING_URL = "https://tracking.example.com/AB123456789PT?lang=pt&ref=memoria";
const TRACKING_CODE = "AB123456789PT";
const ACCOUNT_CODE = "482913";
const ORDER_CODE = "703518";
const CODE_MINUTES = 15;

export const PREVIEW_FIXTURES: readonly TemplateInput[] = [
  {
    template: EmailTemplate.OrderConfirmation,
    orderNumber: ORDER_NUMBER,
    totalCents: 12990,
    currency: "EUR",
  },
  {
    template: EmailTemplate.TrackingCode,
    orderNumber: ORDER_NUMBER,
    code: ORDER_CODE,
    minutes: CODE_MINUTES,
  },
  { template: EmailTemplate.AccountCode, code: ACCOUNT_CODE, minutes: CODE_MINUTES },
  {
    template: EmailTemplate.AccountCode,
    code: ACCOUNT_CODE,
    minutes: CODE_MINUTES,
    purpose: EmailAccountCodePurpose.LinkGoogle,
  },
  {
    template: EmailTemplate.AccountCode,
    code: ACCOUNT_CODE,
    minutes: CODE_MINUTES,
    purpose: EmailAccountCodePurpose.ChangeEmail,
  },
  ...Object.values(EmailSecurityEvent).map((event): TemplateInput => ({
    template: EmailTemplate.AccountSecurityNotice,
    event,
  })),
  {
    template: EmailTemplate.WaitlistConfirmation,
    confirmUrl: CONFIRM_URL,
    forgetUrl: FORGET_URL,
  },
  {
    template: EmailTemplate.NewsletterConfirm,
    confirmUrl: NEWSLETTER_CONFIRM_URL,
    unsubscribeUrl: NEWSLETTER_UNSUBSCRIBE_URL,
  },
  { template: EmailTemplate.SupportReceived, ticketNumber: 42, ticketUrl: TICKET_URL },
  { template: EmailTemplate.SupportReply, ticketNumber: 42, ticketUrl: TICKET_URL },
  {
    template: EmailTemplate.ShippingNotice,
    orderNumber: ORDER_NUMBER,
    trackingUrl: TRACKING_URL,
    trackingCode: TRACKING_CODE,
  },
  { template: EmailTemplate.ShippingNotice, orderNumber: ORDER_NUMBER, trackingUrl: null },
  {
    template: EmailTemplate.ShippingNotice,
    orderNumber: ORDER_NUMBER,
    trackingUrl: null,
    trackingCode: TRACKING_CODE,
  },
  {
    template: EmailTemplate.ShippingNotice,
    orderNumber: ORDER_NUMBER,
    trackingUrl: TRACKING_URL,
  },
  { template: EmailTemplate.DeliveryNotice, orderNumber: ORDER_NUMBER },
  { template: EmailTemplate.OrderCancelled, orderNumber: ORDER_NUMBER, orderUrl: ORDER_URL },
];
